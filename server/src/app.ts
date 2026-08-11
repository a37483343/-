import fs from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import Fastify, {
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
} from 'fastify';
import QRCode from 'qrcode';
import { BusinessRuleError } from './businessError.js';
import {
  loadBusinessServerConfig,
  type BusinessServerConfig,
} from './config.js';
import {
  createBusinessDatabase,
  type BusinessDatabase,
} from './database.js';
import { BusinessRepository } from './repository.js';
import { CommerceRepository } from './commerceRepository.js';
import { WechatPayClient } from './wechatPay.js';
import { deliverVerificationCode } from './verificationDelivery.js';
import {
  createSessionToken,
  createVerificationCode,
  decryptSecret,
  encryptSecret,
  hashSensitiveValue,
  hashSessionToken,
  hashVerificationCode,
  verifyPassword,
  verifyVerificationCode,
} from './security.js';

interface BuildBusinessAppOptions {
  config?: Partial<BusinessServerConfig>;
  database?: BusinessDatabase;
  logger?: boolean;
}

interface AuthenticatedUser {
  id: string;
  email: string | null;
  phone: string | null;
  displayName: string | null;
  loginMethods: Array<'email' | 'phone'>;
  hasPassword: boolean;
  passwordResetAllowed?: boolean;
  role: 'customer' | 'admin';
  status: 'active' | 'frozen';
  lastLoginAt: string | null;
  createdAt: string;
}

class ApiError extends Error {
  constructor(
    message: string,
    readonly statusCode = 400,
  ) {
    super(message);
  }
}

function bodyOf(request: FastifyRequest) {
  if (!request.body || typeof request.body !== 'object' || Array.isArray(request.body)) {
    return {} as Record<string, unknown>;
  }
  return request.body as Record<string, unknown>;
}

function stringValue(value: unknown, field: string, required = true) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (required && !text) throw new ApiError(`${field} is required.`);
  return text;
}

function integerValue(value: unknown, field: string) {
  if (!Number.isInteger(value)) throw new ApiError(`${field} must be an integer.`);
  return value as number;
}

function validateCredentials(body: Record<string, unknown>) {
  const email = stringValue(body.email, 'Email').toLowerCase();
  const password = stringValue(body.password, 'Password');
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new ApiError('Please enter a valid email address.');
  if (password.length < 8) throw new ApiError('Password must contain at least 8 characters.');
  return { email, password };
}

function normalizeIdentity(channel: 'email' | 'phone', input: unknown) {
  const value = stringValue(input, channel === 'email' ? 'Email' : 'Phone number');
  if (channel === 'email') {
    const normalized = value.toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(normalized)) throw new ApiError('Please enter a valid email address.');
    return { value: normalized, normalized };
  }
  let normalized = value.replace(/[\s()-]/g, '');
  if (/^1\d{10}$/.test(normalized)) normalized = `+86${normalized}`;
  if (!/^\+[1-9]\d{7,14}$/.test(normalized)) {
    throw new ApiError('Please enter a valid phone number with a country code.');
  }
  return { value: normalized, normalized };
}

function maskIdentifier(channel: 'email' | 'phone', value: string) {
  if (channel === 'email') {
    const [name, domain] = value.split('@');
    return `${name.slice(0, 2)}***@${domain}`;
  }
  return `${value.slice(0, Math.max(3, value.length - 7))}****${value.slice(-4)}`;
}

function isTrustedReverseProxy(address: string) {
  const normalized = address.replace(/^::ffff:/i, '');
  if (normalized === '127.0.0.1' || normalized === '::1') return true;
  if (/^10\./.test(normalized) || /^192\.168\./.test(normalized)) return true;
  const private172 = /^172\.(\d{1,2})\./.exec(normalized);
  if (private172 && Number(private172[1]) >= 16 && Number(private172[1]) <= 31) return true;
  return /^(?:fc|fd)[0-9a-f]{2}:/i.test(normalized);
}

export async function buildBusinessApp(
  options: BuildBusinessAppOptions = {},
): Promise<FastifyInstance> {
  const config = loadBusinessServerConfig(options.config);
  const database = options.database ?? createBusinessDatabase(config.databasePath);
  const ownsDatabase = !options.database;
  const repository = new BusinessRepository(database);
  const commerce = new CommerceRepository(database);
  repository.ensureAdmin(config.adminEmail, config.adminPassword);
  commerce.ensureLegacyProvider(config.relayBaseUrl);
  const wechatPayReady = WechatPayClient.isReady(config);
  const wechatPay = wechatPayReady ? new WechatPayClient(config) : null;

  const app = Fastify({
    logger: options.logger ?? process.env.NODE_ENV !== 'test',
    // The production port is bound to host loopback. Trust only loopback/private
    // reverse-proxy hops; Nginx overwrites X-Forwarded-For with $remote_addr.
    trustProxy: isTrustedReverseProxy,
    bodyLimit: 30 * 1024 * 1024,
  });
  const pruneOperationalData = () => {
    repository.pruneExpiredOperationalData();
    commerce.failStaleManagedJobs(new Date(Date.now() - 24 * 60 * 60_000).toISOString());
  };
  pruneOperationalData();
  const dataPruneTimer = setInterval(() => {
    try {
      pruneOperationalData();
    } catch (error) {
      app.log.error(error);
    }
  }, 6 * 60 * 60_000);
  dataPruneTimer.unref();
  app.addHook('onClose', async () => clearInterval(dataPruneTimer));

  await app.register(cookie);
  await app.register(helmet, {
    contentSecurityPolicy: process.env.NODE_ENV === 'production'
      ? {
          directives: {
            defaultSrc: ["'self'"],
            baseUri: ["'self'"],
            objectSrc: ["'none'"],
            frameAncestors: ["'none'"],
            scriptSrc: ["'self'", "'unsafe-inline'"],
            styleSrc: ["'self'", "'unsafe-inline'"],
            connectSrc: ["'self'", 'https:'],
            imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
            mediaSrc: ["'self'", 'data:', 'blob:', 'https:'],
            workerSrc: ["'self'", 'blob:'],
          },
        }
      : false,
  });
  await app.register(multipart, {
    limits: { fileSize: 20 * 1024 * 1024, files: 17, fields: 32 },
  });

  app.addHook('preParsing', async (request, _reply, payload) => {
    if (!request.url.startsWith('/api/payments/wechat/notify')) return payload;
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of payload) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buffer.length;
      if (size > 1024 * 1024) throw new ApiError('Payment notification is too large.', 413);
      chunks.push(buffer);
    }
    const rawBody = Buffer.concat(chunks);
    (request as FastifyRequest & { rawBody?: Buffer }).rawBody = rawBody;
    return Readable.from(rawBody);
  });

  if (fs.existsSync(config.staticDirectory)) {
    await app.register(fastifyStatic, {
      root: config.staticDirectory,
      prefix: '/',
      wildcard: false,
    });
  }

  app.setErrorHandler((error, _request, reply) => {
    const apiError = error instanceof ApiError;
    const businessError = error instanceof BusinessRuleError;
    const frameworkStatus = Number((error as { statusCode?: number }).statusCode);
    const statusCode = apiError || businessError
      ? error.statusCode
      : frameworkStatus >= 400 && frameworkStatus < 500
        ? frameworkStatus
        : 500;
    if (statusCode >= 500) app.log.error(error);
    const message = apiError || businessError
      ? error.message
      : statusCode < 500
        ? '请求格式不正确，请检查后重试。'
        : '服务器暂时无法处理请求，请稍后重试。';
    void reply.code(statusCode).send({ error: message });
  });

  const rateBuckets = new Map<string, { count: number; resetsAt: number }>();
  const rateBucketCleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of rateBuckets) {
      if (bucket.resetsAt <= now) rateBuckets.delete(key);
    }
  }, 10 * 60_000);
  rateBucketCleanupTimer.unref();
  app.addHook('onClose', async () => clearInterval(rateBucketCleanupTimer));
  app.addHook('preHandler', async (request) => {
    const pathname = request.url.split('?')[0];
    const policy = pathname === '/api/auth/login' || pathname === '/api/auth/register'
      ? { group: 'auth', limit: 10, windowMs: 15 * 60_000 }
      : pathname === '/api/auth/code/request'
        ? { group: 'auth-code-request', limit: 8, windowMs: 15 * 60_000 }
        : pathname === '/api/auth/code/verify'
          ? { group: 'auth-code-verify', limit: 15, windowMs: 15 * 60_000 }
      : pathname.startsWith('/api/managed/')
        ? { group: 'managed', limit: 120, windowMs: 60_000 }
        : pathname === '/api/orders' && request.method === 'POST'
          ? { group: 'order-create', limit: 20, windowMs: 60 * 60_000 }
        : undefined;
    if (!policy) return;
    const key = `${policy.group}:${request.ip}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetsAt <= now) {
      rateBuckets.set(key, { count: 1, resetsAt: now + policy.windowMs });
      return;
    }
    bucket.count += 1;
    if (bucket.count > policy.limit) throw new ApiError('请求过于频繁，请稍后重试。', 429);
  });

  function requestAuthMetadata(request: FastifyRequest) {
    return {
      ipHash: hashSensitiveValue(request.ip, config.encryptionSecret),
      userAgent: String(request.headers['user-agent'] ?? '').slice(0, 500),
    };
  }

  function issueSession(
    request: FastifyRequest,
    reply: FastifyReply,
    userId: string,
    authMethod: 'password' | 'verification-code' = 'password',
  ) {
    const token = createSessionToken();
    const ttlSeconds = config.sessionTtlDays * 24 * 60 * 60;
    repository.createSession(
      userId,
      hashSessionToken(token),
      new Date(Date.now() + ttlSeconds * 1000).toISOString(),
      { ...requestAuthMetadata(request), authMethod },
    );
    repository.touchLastLogin(userId);
    reply.setCookie(config.sessionCookieName, token, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: config.secureCookies,
      maxAge: ttlSeconds,
    });
  }

  function clearSession(request: FastifyRequest, reply: FastifyReply) {
    const token = request.cookies[config.sessionCookieName];
    if (token) repository.deleteSession(hashSessionToken(token));
    reply.clearCookie(config.sessionCookieName, { path: '/' });
  }

  function resolveUser(request: FastifyRequest) {
    const token = request.cookies[config.sessionCookieName];
    return token ? repository.resolveSession(hashSessionToken(token)) as AuthenticatedUser | undefined : undefined;
  }

  function requireUser(request: FastifyRequest) {
    const user = resolveUser(request);
    if (!user) throw new ApiError('Please sign in first.', 401);
    return user;
  }

  function requireAdmin(request: FastifyRequest) {
    const user = requireUser(request);
    if (user.role !== 'admin') throw new ApiError('Administrator access is required.', 403);
    return user;
  }

  app.get('/api/health', async () => ({ ok: true, service: 'canvas-business' }));

  app.get('/api/public/config', async () => {
    const aiCatalog = commerce.publicAiCatalog();
    const managedImageChannelAvailable = (aiCatalog.models as Array<{ capability?: string }>)
      .some((model) => model.capability === 'image');

    return {
      customerServiceWechat: config.customerServiceWechat,
      customerServiceQrUrl: config.customerServiceQrUrl,
      checkoutMode: wechatPayReady ? 'automatic' : 'manual',
      managedImageChannelAvailable,
      automaticPaymentReady: wechatPayReady,
      emailCodeAvailable: Boolean(config.authEmailWebhookUrl || config.authExposeDevelopmentCodes),
      phoneCodeAvailable: Boolean(config.authSmsWebhookUrl || config.authExposeDevelopmentCodes),
      passwordRegistrationAvailable: config.authPasswordRegistrationEnabled,
    };
  });

  app.get('/api/products', async () => ({ products: repository.listProducts() }));
  app.get('/api/ai/catalog', async () => commerce.publicAiCatalog());

  app.post('/api/auth/register', async (request, reply) => {
    if (!config.authPasswordRegistrationEnabled) {
      throw new ApiError('请使用邮箱验证码或手机验证码完成注册。', 403);
    }
    const credentials = validateCredentials(bodyOf(request));
    const user = repository.createCustomer(credentials.email, credentials.password);
    issueSession(request, reply, user.id);
    const metadata = requestAuthMetadata(request);
    repository.recordAuthEvent({
      userId: user.id,
      eventType: 'register.password',
      result: 'success',
      identifierMasked: maskIdentifier('email', credentials.email),
      ...metadata,
    });
    return { user };
  });

  app.post('/api/auth/login', async (request, reply) => {
    const { email, password } = validateCredentials(bodyOf(request));
    const metadata = requestAuthMetadata(request);
    const identifierMasked = maskIdentifier('email', email);
    if (repository.recentFailedAuthCount(identifierMasked, metadata.ipHash) >= 10) {
      repository.recordAuthEvent({
        eventType: 'login.password',
        result: 'blocked',
        identifierMasked,
        ...metadata,
      });
      throw new ApiError('Too many failed sign-in attempts. Please try again later.', 429);
    }
    const user = repository.findUserByEmail(email);
    if (!user || !verifyPassword(password, user.password_hash) || user.status !== 'active') {
      repository.recordAuthEvent({
        userId: user?.id,
        eventType: 'login.password',
        result: 'failure',
        identifierMasked,
        ...metadata,
      });
      throw new ApiError('Email or password is incorrect.', 401);
    }
    issueSession(request, reply, user.id);
    repository.recordAuthEvent({
      userId: user.id,
      eventType: 'login.password',
      result: 'success',
      identifierMasked,
      ...metadata,
    });
    return { user: repository.getPublicUser(user.id) };
  });

  app.post('/api/auth/logout', async (request, reply) => {
    const user = resolveUser(request);
    clearSession(request, reply);
    if (user) {
      repository.recordAuthEvent({
        userId: user.id,
        eventType: 'logout',
        result: 'success',
        ...requestAuthMetadata(request),
      });
    }
    return { ok: true };
  });

  app.get('/api/auth/me', async (request) => ({ user: requireUser(request) }));

  app.post('/api/auth/code/request', async (request, reply) => {
    const body = bodyOf(request);
    const channel = stringValue(body.channel, 'Channel');
    const purpose = stringValue(body.purpose, 'Purpose');
    if (channel !== 'email' && channel !== 'phone') throw new ApiError('Unsupported verification channel.');
    if (purpose !== 'login' && purpose !== 'register' && purpose !== 'bind') {
      throw new ApiError('Unsupported verification purpose.');
    }
    const identity = normalizeIdentity(channel, body.target);
    const currentUser = purpose === 'bind' ? requireUser(request) : resolveUser(request);
    const metadata = requestAuthMetadata(request);
    const identifierMasked = maskIdentifier(channel, identity.normalized);
    const state = repository.verificationRequestState(channel, identity.normalized);
    if (state.retryAfterSeconds > 0 || state.requestsLastHour >= 5) {
      repository.recordAuthEvent({
        userId: currentUser?.id,
        eventType: 'verification.request',
        result: 'blocked',
        identifierMasked,
        ...metadata,
        metadata: { channel, purpose, retryAfterSeconds: state.retryAfterSeconds },
      });
      reply.header('Retry-After', String(Math.max(state.retryAfterSeconds, 60)));
      throw new ApiError('Verification requests are too frequent. Please try again later.', 429);
    }
    const challengeId = randomUUID();
    const code = createVerificationCode();
    const expiresAt = new Date(Date.now() + config.authCodeTtlMinutes * 60_000).toISOString();
    repository.createVerificationChallenge({
      id: challengeId,
      userId: currentUser?.id,
      channel,
      purpose,
      targetValue: identity.value,
      normalizedTarget: identity.normalized,
      codeHash: hashVerificationCode(code, challengeId, config.encryptionSecret),
      expiresAt,
      requestIpHash: metadata.ipHash,
      maxAttempts: config.authCodeMaxAttempts,
    });
    let delivery: Awaited<ReturnType<typeof deliverVerificationCode>>;
    try {
      delivery = await deliverVerificationCode(config, {
        channel,
        target: identity.value,
        code,
        purpose,
        expiresInMinutes: config.authCodeTtlMinutes,
      });
    } catch (error) {
      repository.deleteVerificationChallenge(challengeId);
      repository.recordAuthEvent({
        userId: currentUser?.id,
        eventType: 'verification.delivery',
        result: 'failure',
        identifierMasked,
        ...metadata,
        metadata: { channel, purpose },
      });
      throw new ApiError(error instanceof Error ? error.message : 'Verification delivery failed.', 503);
    }
    repository.recordAuthEvent({
      userId: currentUser?.id,
      eventType: 'verification.request',
      result: 'success',
      identifierMasked,
      ...metadata,
      metadata: { channel, purpose, delivery: delivery.mode },
    });
    return {
      challengeId,
      expiresAt,
      retryAfterSeconds: 60,
      ...(delivery.mode === 'development' ? { developmentCode: code } : {}),
    };
  });

  app.post('/api/auth/code/verify', async (request, reply) => {
    const body = bodyOf(request);
    const challengeId = stringValue(body.challengeId, 'Challenge');
    const code = stringValue(body.code, 'Verification code');
    if (!/^\d{6}$/.test(code)) throw new ApiError('Verification code must contain 6 digits.');
    const challenge = repository.getVerificationChallenge(challengeId);
    const metadata = requestAuthMetadata(request);
    if (!challenge || challenge.consumed_at || Date.parse(challenge.expires_at) <= Date.now()) {
      throw new ApiError('Verification code has expired. Please request a new code.', 410);
    }
    const identifierMasked = maskIdentifier(challenge.channel, challenge.normalized_target);
    if (challenge.attempts >= challenge.max_attempts) {
      repository.recordAuthEvent({
        userId: challenge.user_id ?? undefined,
        eventType: 'verification.verify',
        result: 'blocked',
        identifierMasked,
        ...metadata,
      });
      throw new ApiError('Too many incorrect verification attempts. Request a new code.', 429);
    }
    if (!verifyVerificationCode(code, challenge.id, config.encryptionSecret, challenge.code_hash)) {
      repository.recordVerificationFailure(challenge.id);
      repository.recordAuthEvent({
        userId: challenge.user_id ?? undefined,
        eventType: 'verification.verify',
        result: 'failure',
        identifierMasked,
        ...metadata,
      });
      throw new ApiError('Verification code is incorrect.', 401);
    }

    if (challenge.purpose === 'bind') {
      const user = requireUser(request);
      if (challenge.user_id !== user.id) throw new ApiError('Verification request does not belong to this account.', 403);
      if (!repository.consumeVerificationChallenge(challenge.id)) throw new ApiError('Verification code is no longer valid.', 410);
      try {
        const updatedUser = repository.bindVerifiedIdentity(
          user.id,
          challenge.channel,
          challenge.target_value,
          challenge.normalized_target,
        );
        repository.recordAuthEvent({
          userId: user.id,
          eventType: 'identity.bind',
          result: 'success',
          identifierMasked,
          ...metadata,
          metadata: { channel: challenge.channel },
        });
        return { user: updatedUser };
      } catch (error) {
        repository.recordAuthEvent({
          userId: user.id,
          eventType: 'identity.bind',
          result: 'blocked',
          identifierMasked,
          ...metadata,
          metadata: { channel: challenge.channel, reason: 'identity-conflict' },
        });
        throw new ApiError(error instanceof Error ? error.message : 'Identity binding failed.', 409);
      }
    }

    let user = repository.findUserByIdentity(challenge.channel, challenge.normalized_target);
    if (!user && challenge.purpose === 'login') {
      repository.recordVerificationFailure(challenge.id);
      repository.recordAuthEvent({
        eventType: 'login.code',
        result: 'failure',
        identifierMasked,
        ...metadata,
      });
      throw new ApiError('No account is registered with this email address or phone number.', 401);
    }
    if (!user) {
      repository.createPasswordlessCustomer(
        challenge.channel,
        challenge.target_value,
        challenge.normalized_target,
      );
      user = repository.findUserByIdentity(challenge.channel, challenge.normalized_target);
    }
    if (!user || user.status !== 'active') throw new ApiError('This account is not available.', 403);
    if (!repository.consumeVerificationChallenge(challenge.id)) throw new ApiError('Verification code is no longer valid.', 410);
    issueSession(request, reply, user.id, 'verification-code');
    repository.recordAuthEvent({
      userId: user.id,
      eventType: challenge.purpose === 'register' ? 'register.code' : 'login.code',
      result: 'success',
      identifierMasked,
      ...metadata,
      metadata: { channel: challenge.channel },
    });
    return {
      user: {
        ...repository.getPublicUser(user.id),
        passwordResetAllowed: true,
      },
    };
  });

  app.post('/api/auth/change-password', async (request, reply) => {
    const user = requireUser(request);
    const body = bodyOf(request);
    const currentPassword = stringValue(body.currentPassword, 'Current password');
    const newPassword = stringValue(body.newPassword, 'New password');
    if (!verifyPassword(currentPassword, repository.requirePasswordHash(user.id))) {
      throw new ApiError('当前密码不正确。', 401);
    }
    repository.changePassword(user.id, newPassword);
    reply.clearCookie(config.sessionCookieName, { path: '/' });
    issueSession(request, reply, user.id);
    return { ok: true, user: repository.getPublicUser(user.id) };
  });

  app.post('/api/auth/set-password', async (request, reply) => {
    const user = requireUser(request);
    if (repository.requirePasswordHash(user.id).startsWith('scrypt:') && !user.passwordResetAllowed) {
      throw new ApiError('该账户已经设置密码，请使用修改密码功能。', 409);
    }
    const newPassword = stringValue(bodyOf(request).newPassword, 'New password');
    repository.changePassword(user.id, newPassword);
    reply.clearCookie(config.sessionCookieName, { path: '/' });
    issueSession(request, reply, user.id);
    return { ok: true, user: repository.getPublicUser(user.id) };
  });

  app.post('/api/account/notifications/:id/read', async (request) => {
    const user = requireUser(request);
    const { id } = request.params as { id: string };
    repository.markNotificationRead(user.id, id);
    return { ok: true };
  });

  app.get('/api/account/summary', async (request) => {
    const user = requireUser(request);
    return {
      ...repository.accountSummary(user.id),
      user,
      aiPoints: commerce.pointAccount(user.id),
    };
  });

  app.get('/api/orders', async (request) => {
    const user = requireUser(request);
    return { orders: repository.listOrders(user.id) };
  });

  app.post('/api/orders', async (request, reply) => {
    const user = requireUser(request);
    const body = bodyOf(request);
    const productId = stringValue(body.productId, 'Product');
    const customerNote = stringValue(body.customerNote, 'Customer note', false);
    const order = repository.createOrder(user.id, productId, customerNote);
    return reply.code(201).send({ order });
  });

  app.post('/api/payments/wechat/native/:orderId', async (request) => {
    const user = requireUser(request);
    if (!wechatPay) throw new ApiError('微信自动支付尚未配置，请使用人工收款通道。', 503);
    const { orderId } = request.params as { orderId: string };
    const order = commerce.checkoutOrder(user.id, orderId);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    const checkout = await wechatPay.createNativeOrder({
      orderNo: order.order_no,
      description: order.product_name,
      amountCents: order.amount_cents,
      expiresAt,
    });
    return {
      channel: 'wechat-native',
      qrCodeDataUrl: await QRCode.toDataURL(checkout.codeUrl, {
        width: 320,
        margin: 2,
        errorCorrectionLevel: 'M',
      }),
      expiresAt: checkout.expiresAt,
      orderNo: order.order_no,
    };
  });

  app.post('/api/payments/wechat/notify', async (request, reply) => {
    if (!wechatPay) throw new ApiError('微信支付回调未启用。', 503);
    const rawBody = (request as FastifyRequest & { rawBody?: Buffer }).rawBody;
    if (!rawBody) throw new ApiError('微信支付回调原始报文缺失。');
    const notification = wechatPay.verifyAndDecryptNotification(rawBody, {
      timestamp: request.headers['wechatpay-timestamp'] as string | undefined,
      nonce: request.headers['wechatpay-nonce'] as string | undefined,
      signature: request.headers['wechatpay-signature'] as string | undefined,
      serial: request.headers['wechatpay-serial'] as string | undefined,
    });
    const payment = notification.payment;
    if (notification.eventType !== 'TRANSACTION.SUCCESS' || payment.trade_state !== 'SUCCESS') {
      throw new ApiError('微信支付回调不是成功支付事件。');
    }
    if (payment.mchid !== config.wechatPayMchId || payment.appid !== config.wechatPayAppId) {
      throw new ApiError('微信支付回调商户身份不匹配。');
    }
    commerce.processVerifiedPaymentEvent({
      channel: 'wechat-native',
      eventId: notification.eventId,
      payloadHash: notification.payloadHash,
      orderNo: payment.out_trade_no,
      providerTransactionId: payment.transaction_id,
      amountCents: payment.amount.total,
      currency: payment.amount.currency,
      paidAt: payment.success_time,
    });
    return reply.code(200).send({ code: 'SUCCESS', message: '成功' });
  });

  app.get('/api/payments/wechat/order/:orderId', async (request) => {
    const user = requireUser(request);
    if (!wechatPay) throw new ApiError('微信自动支付尚未配置。', 503);
    const { orderId } = request.params as { orderId: string };
    const order = repository.getOrder(orderId) as { id: string; user_id: string; order_no: string; amount_cents: number } | undefined;
    if (!order || order.user_id !== user.id) throw new ApiError('订单不存在。', 404);
    const payment = await wechatPay.queryNativeOrder(order.order_no);
    if (payment.trade_state === 'SUCCESS' && payment.transaction_id) {
      commerce.processVerifiedPaymentEvent({
        channel: 'wechat-native-query',
        eventId: `query:${payment.transaction_id}`,
        payloadHash: createHash('sha256').update(JSON.stringify(payment)).digest('hex'),
        orderNo: payment.out_trade_no,
        providerTransactionId: payment.transaction_id,
        amountCents: payment.amount.total,
        currency: payment.amount.currency,
        paidAt: payment.success_time || new Date().toISOString(),
      });
    } else if (['CLOSED', 'REVOKED', 'PAYERROR'].includes(payment.trade_state)) {
      commerce.cancelPendingOrderByGateway(order.id);
    }
    return { order: repository.getOrder(orderId), payment };
  });

  app.post('/api/payments/wechat/order/:orderId/close', async (request) => {
    const user = requireUser(request);
    if (!wechatPay) throw new ApiError('微信自动支付尚未配置。', 503);
    const { orderId } = request.params as { orderId: string };
    const order = repository.getOrder(orderId) as { id: string; user_id: string; order_no: string } | undefined;
    if (!order || order.user_id !== user.id) throw new ApiError('订单不存在。', 404);
    await wechatPay.closeNativeOrder(order.order_no);
    commerce.cancelPendingOrderByGateway(order.id);
    return { order: repository.getOrder(orderId) };
  });

  app.get('/api/managed/jobs/:jobId', async (request, reply) => {
    const user = requireUser(request);
    const { jobId } = request.params as { jobId: string };
    const job = commerce.managedJobForUser(jobId, user.id);
    if (!job) throw new ApiError('AI 任务不存在。', 404);
    if (job.status !== 'running') {
      reply.header('Cache-Control', 'no-store');
      reply.header('X-AI-Job-Id', job.id);
      reply.header('X-AI-Points-Charged', String(job.charged_points));
      return { jobId: job.id, status: job.status, error: job.error, result: null };
    }
    if (!job.provider_job_id) {
      commerce.settleManagedJob(job.id, false, '上游异步任务没有返回任务 ID。');
      throw new ApiError('上游异步任务没有返回可查询的任务 ID，预扣积分已退回。', 502);
    }
    let encryptedKey = job.encrypted_api_key;
    if (!encryptedKey) {
      encryptedKey = repository.managedRelayCredential(user.id)?.encrypted_key ?? null;
    }
    if (!encryptedKey) {
      commerce.settleManagedJob(job.id, false, 'AI 服务密钥尚未配置。');
      throw new ApiError('AI 服务密钥尚未配置，预扣积分已退回。', 503);
    }
    let dimensions: Record<string, unknown> = {};
    try {
      dimensions = JSON.parse(job.pricing_dimensions_json || '{}') as Record<string, unknown>;
    } catch {
      // Fall back to the conventional OpenAI-compatible status route.
    }
    const encodedProviderJobId = encodeURIComponent(job.provider_job_id);
    const configuredTemplate = typeof dimensions.statusPathTemplate === 'string'
      ? dimensions.statusPathTemplate.trim()
      : '';
    const defaultCollection = job.endpoint_path.replace(/\/generations$/i, '');
    const defaultStatusPath = `${defaultCollection}/${encodedProviderJobId}`;
    const baseIncludesV1 = /\/v1$/i.test(job.base_url.replace(/\/+$/, ''));
    const statusPath = (configuredTemplate
      ? configuredTemplate.replaceAll('{id}', encodedProviderJobId)
      : baseIncludesV1 ? defaultStatusPath : `v1/${defaultStatusPath}`
    ).replace(/^\/+/, '');
    if (!statusPath || /^https?:/i.test(statusPath)) {
      throw new ApiError('模型状态查询路径配置不正确。', 500);
    }
    const upstream = await fetch(`${job.base_url.replace(/\/+$/, '')}/${statusPath}`, {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${decryptSecret(encryptedKey, config.encryptionSecret)}`,
        'X-Canvas-User': user.id,
        'X-Canvas-AI-Job': job.id,
      },
      signal: AbortSignal.timeout(Math.min(job.timeout_ms, 30_000)),
    });
    const payload = await upstream.json().catch(() => ({})) as Record<string, unknown>;
    if (!upstream.ok) {
      throw new ApiError(`上游任务状态查询失败（HTTP ${upstream.status}）。`, 502);
    }
    const rawStatus = String(payload.status ?? payload.state ?? '').toLowerCase();
    const succeeded = ['succeeded', 'completed', 'complete', 'success', 'done'].includes(rawStatus);
    const failed = ['failed', 'error', 'cancelled', 'canceled', 'rejected'].includes(rawStatus);
    let chargedPoints = 0;
    let status = rawStatus || 'running';
    if (succeeded || failed) {
      const usage = payload.usage && typeof payload.usage === 'object'
        ? payload.usage as Record<string, unknown>
        : {};
      const settled = commerce.settleManagedJob(
        job.id,
        succeeded,
        failed ? String(payload.error ?? payload.message ?? '上游异步任务失败。') : '',
        {
          inputTokens: Number(usage.prompt_tokens ?? usage.input_tokens ?? 0) || undefined,
          outputTokens: Number(usage.completion_tokens ?? usage.output_tokens ?? 0) || undefined,
          units: Number(usage.seconds ?? usage.duration ?? 0) || undefined,
        },
      ) as { charged_points?: number; status?: string };
      chargedPoints = Number(settled.charged_points ?? 0);
      status = String(settled.status ?? (succeeded ? 'succeeded' : 'failed'));
    }
    reply.header('Cache-Control', 'no-store');
    reply.header('X-AI-Job-Id', job.id);
    reply.header('X-AI-Points-Charged', succeeded ? String(chargedPoints) : failed ? '0' : 'pending');
    return { jobId: job.id, providerJobId: job.provider_job_id, status, result: payload };
  });

  app.post('/api/managed/*', async (request, reply) => {
    const user = requireUser(request);
    const wildcard = (request.params as { '*': string })['*'].replace(/^\/+/, '');
    if (!/^(?:v1\/)?(?:images\/(?:generations|edits)|chat\/completions|videos\/generations|audio\/speech)$/.test(wildcard)) {
      throw new ApiError('Managed relay route is not allowed.', 404);
    }
    const endpointPath = wildcard.replace(/^v1\//i, '');
    const isMultipart = typeof (request as FastifyRequest & { isMultipart?: () => boolean }).isMultipart === 'function'
      && Boolean((request as FastifyRequest & { isMultipart: () => boolean }).isMultipart());
    let body = bodyOf(request);
    let upstreamBody: string | FormData;
    if (isMultipart) {
      const formData = new FormData();
      const parts = (request as FastifyRequest & { parts: () => AsyncIterableIterator<any> }).parts();
      const fields: Record<string, unknown> = {};
      for await (const part of parts) {
        if (part.type === 'file') {
          const buffer = await part.toBuffer();
          formData.append(part.fieldname, new Blob([Uint8Array.from(buffer)], { type: part.mimetype }), part.filename);
        } else {
          fields[part.fieldname] = part.value;
          formData.append(part.fieldname, String(part.value ?? ''));
        }
      }
      body = fields;
      upstreamBody = formData;
    } else {
      upstreamBody = JSON.stringify(request.body ?? {});
    }
    const requestedModel = typeof body.model === 'string' && body.model.trim()
      ? body.model.trim()
      : endpointPath === 'images/generations' || endpointPath === 'images/edits'
        ? 'gpt-image-2'
        : endpointPath === 'chat/completions'
          ? 'platform-text-default'
          : endpointPath === 'videos/generations'
            ? 'platform-video-default'
            : 'platform-audio-default';
    const rawUnits = endpointPath === 'images/generations' || endpointPath === 'images/edits'
      ? Number(body.n ?? 1)
      : endpointPath === 'videos/generations'
        ? Number(body.duration ?? body.seconds ?? 1)
        : 1;
    const headerReference = request.headers['x-canvas-request-id'];
    const referenceKey = typeof headerReference === 'string' && headerReference.trim()
      ? headerReference.trim().slice(0, 180)
      : `managed:${user.id}:${randomUUID()}`;
    const reservation = commerce.reserveManagedJob({
      userId: user.id,
      requestedModel,
      endpointPath,
      units: Number.isFinite(rawUnits) ? rawUnits : 1,
      referenceKey,
      inputTokens: endpointPath === 'chat/completions'
        ? Math.ceil(JSON.stringify(body.messages ?? '').length / 2)
        : undefined,
      maxOutputTokens: endpointPath === 'chat/completions'
        ? Number(body.max_tokens ?? body.max_completion_tokens ?? 512)
        : undefined,
      characters: endpointPath === 'audio/speech'
        ? String(body.input ?? body.text ?? '').length
        : endpointPath === 'chat/completions'
          ? JSON.stringify(body.messages ?? '').length
          : undefined,
    });
    let encryptedKey = reservation.model.encrypted_api_key;
    if (!encryptedKey) {
      const relay = repository.managedRelayCredential(user.id);
      encryptedKey = relay?.encrypted_key ?? null;
    }
    if (!encryptedKey) {
      commerce.settleManagedJob(reservation.jobId, false, 'AI 服务密钥尚未配置。');
      throw new ApiError('AI 服务密钥尚未配置。', 503);
    }
    const rawKey = decryptSecret(encryptedKey, config.encryptionSecret);
    const baseUrl = reservation.model.base_url.replace(/\/+$/, '');
    const baseIncludesV1 = /\/v1$/i.test(baseUrl);
    const upstreamPath = baseIncludesV1 ? wildcard.replace(/^v1\//i, '') : wildcard;
    const search = request.url.includes('?') ? request.url.slice(request.url.indexOf('?')) : '';
    try {
      const upstreamHeaders: Record<string, string> = {
        Accept: request.headers.accept ?? 'application/json',
        Authorization: `Bearer ${rawKey}`,
        'X-Canvas-User': user.id,
        'X-Canvas-AI-Job': reservation.jobId,
      };
      if (!isMultipart) upstreamHeaders['Content-Type'] = 'application/json';
      const upstream = await fetch(`${baseUrl}/${upstreamPath}${search}`, {
        method: 'POST',
        headers: upstreamHeaders,
        body: upstreamBody,
        signal: AbortSignal.timeout(reservation.model.timeout_ms),
      });
      const responseBody = Buffer.from(await upstream.arrayBuffer());
      const responseContentType = upstream.headers.get('content-type');
      let responseJson: Record<string, unknown> | undefined;
      if (responseContentType?.includes('application/json')) {
        try {
          responseJson = JSON.parse(responseBody.toString('utf8')) as Record<string, unknown>;
        } catch {
          // Preserve and return non-standard upstream payloads unchanged.
        }
      }
      const taskStatus = String(responseJson?.status ?? '').toLowerCase();
      const pending = upstream.ok && (
        upstream.status === 202 || ['queued', 'pending', 'running', 'in_progress'].includes(taskStatus)
      );
      const usagePayload = responseJson?.usage && typeof responseJson.usage === 'object'
        ? responseJson.usage as Record<string, unknown>
        : {};
      if (pending) {
        const providerJobId = String(responseJson?.id ?? responseJson?.task_id ?? '');
        if (!providerJobId) {
          commerce.settleManagedJob(reservation.jobId, false, '上游异步任务没有返回任务 ID。');
          throw new ApiError('上游异步任务没有返回可查询的任务 ID，预扣积分已退回。', 502);
        }
        commerce.markManagedJobPending(reservation.jobId, providerJobId);
      } else {
        commerce.settleManagedJob(
          reservation.jobId,
          upstream.ok,
          upstream.ok ? '' : `上游模型返回 HTTP ${upstream.status}`,
          {
            inputTokens: Number(usagePayload.prompt_tokens ?? usagePayload.input_tokens ?? 0) || undefined,
            outputTokens: Number(usagePayload.completion_tokens ?? usagePayload.output_tokens ?? 0) || undefined,
            units: endpointPath === 'images/generations' || endpointPath === 'images/edits'
              ? Number(body.n ?? 1)
              : undefined,
          },
        );
      }
      const contentType = upstream.headers.get('content-type');
      if (contentType) reply.header('Content-Type', contentType);
      reply.header('Cache-Control', 'no-store');
      reply.header('X-AI-Points-Charged', pending ? 'pending' : upstream.ok ? String(reservation.points) : '0');
      reply.header('X-AI-Job-Id', reservation.jobId);
      return reply.code(upstream.status).send(responseBody);
    } catch (error) {
      commerce.settleManagedJob(
        reservation.jobId,
        false,
        error instanceof Error ? error.message : '上游模型请求失败。',
      );
      throw error;
    }
  });

  app.post('/api/usage/skill-tasks/consume', async (request) => {
    const user = requireUser(request);
    const body = bodyOf(request);
    return commerce.consumeOperationsTask(
      user.id,
      stringValue(body.taskType, 'Task type'),
      stringValue(body.referenceKey, 'Reference key'),
    );
  });

  app.get('/api/admin/dashboard', async (request) => {
    requireAdmin(request);
    return {
      ...repository.adminDashboard(),
      commerce: commerce.adminMetrics(),
    };
  });

  app.get('/api/admin/orders', async (request) => {
    requireAdmin(request);
    return { orders: repository.listOrders() };
  });

  app.get('/api/admin/users', async (request) => {
    requireAdmin(request);
    return { users: repository.listUsers() };
  });

  app.get('/api/admin/auth/events', async (request) => {
    requireAdmin(request);
    return { events: repository.listAuthEvents() };
  });

  app.get('/api/admin/products', async (request) => {
    requireAdmin(request);
    return { products: repository.listProducts(true) };
  });

  app.get('/api/admin/ai/config', async (request) => {
    requireAdmin(request);
    return commerce.aiConfiguration();
  });

  app.patch('/api/admin/ai/settings', async (request) => {
    const admin = requireAdmin(request);
    return { settings: commerce.updateAiSettings(bodyOf(request), admin.id) };
  });

  app.get('/api/admin/ai/jobs', async (request) => {
    requireAdmin(request);
    return { jobs: commerce.adminAiJobs() };
  });

  app.get('/api/admin/payments/events', async (request) => {
    requireAdmin(request);
    return commerce.adminPaymentEvents();
  });

  app.post('/api/admin/ai/jobs/:id/cancel', async (request) => {
    const admin = requireAdmin(request);
    const { id } = request.params as { id: string };
    return { job: commerce.cancelManagedJob(id, admin.id) };
  });

  app.patch('/api/admin/ai/providers/:id', async (request) => {
    const admin = requireAdmin(request);
    const { id } = request.params as { id: string };
    const body = bodyOf(request);
    const rawKey = stringValue(body.apiKey, 'API Key', false);
    return {
      provider: commerce.updateAiProvider(
        id,
        body,
        rawKey ? encryptSecret(rawKey, config.encryptionSecret) : undefined,
        admin.id,
      ),
    };
  });

  app.post('/api/admin/ai/providers', async (request, reply) => {
    const admin = requireAdmin(request);
    const body = bodyOf(request);
    const rawKey = stringValue(body.apiKey, 'API Key', false);
    return reply.code(201).send({
      provider: commerce.createAiProvider(body, rawKey ? encryptSecret(rawKey, config.encryptionSecret) : undefined, admin.id),
    });
  });

  app.delete('/api/admin/ai/providers/:id', async (request) => {
    const admin = requireAdmin(request);
    const { id } = request.params as { id: string };
    commerce.deleteAiProvider(id, admin.id);
    return { ok: true };
  });

  app.post('/api/admin/ai/providers/:id/test', async (request) => {
    requireAdmin(request);
    const { id } = request.params as { id: string };
    const provider = commerce.aiProviderCredential(id);
    const baseUrl = provider.base_url.replace(/\/+$/, '');
    const modelsUrl = /\/v1$/i.test(baseUrl) ? `${baseUrl}/models` : `${baseUrl}/v1/models`;
    const startedAt = Date.now();
    const response = await fetch(modelsUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${decryptSecret(provider.encrypted_api_key!, config.encryptionSecret)}`,
      },
      signal: AbortSignal.timeout(Math.min(provider.timeout_ms, 30_000)),
    });
    await response.body?.cancel();
    if (!response.ok) throw new ApiError(`连接测试失败：上游返回 HTTP ${response.status}`, 502);
    return { ok: true, latencyMs: Date.now() - startedAt };
  });

  app.patch('/api/admin/ai/models/:id', async (request) => {
    const admin = requireAdmin(request);
    const { id } = request.params as { id: string };
    return { model: commerce.updateAiModel(id, bodyOf(request), admin.id) };
  });

  app.post('/api/admin/ai/models', async (request, reply) => {
    const admin = requireAdmin(request);
    return reply.code(201).send({ model: commerce.createAiModel(bodyOf(request), admin.id) });
  });

  app.delete('/api/admin/ai/models/:id', async (request) => {
    const admin = requireAdmin(request);
    const { id } = request.params as { id: string };
    commerce.deleteAiModel(id, admin.id);
    return { ok: true };
  });

  app.post('/api/admin/orders/:id/refund', async (request) => {
    const admin = requireAdmin(request);
    if (!wechatPay) throw new ApiError('微信自动支付尚未配置。', 503);
    const { id } = request.params as { id: string };
    const body = bodyOf(request);
    const refund = commerce.beginRefund(id, admin.id, stringValue(body.reason, 'Reason', false));
    const refundRecord = refund as Record<string, unknown>;
    if (String(refundRecord.status) === 'succeeded') return { refund };
    try {
      const order = repository.getOrder(id) as { order_no: string; amount_cents: number } | undefined;
      if (!order) throw new Error('订单不存在。');
      const remote = await wechatPay.createRefund({
        orderNo: order.order_no,
        refundNo: String(refundRecord.out_refund_no),
        amountCents: Number(refundRecord.amount_cents),
        totalCents: order.amount_cents,
        reason: stringValue(body.reason, 'Reason', false),
      });
      const status = remote.status === 'SUCCESS' ? 'succeeded' : 'processing';
      return { refund: commerce.updateRefundState(String(refundRecord.out_refund_no), status, { providerRefundId: remote.refund_id }, admin.id) };
    } catch (error) {
      const message = error instanceof Error ? error.message : '退款请求失败。';
      commerce.updateRefundState(String(refundRecord.out_refund_no), 'failed', { error: message }, admin.id);
      throw new ApiError(message, 502);
    }
  });

  app.post('/api/admin/refunds/:refundNo/sync', async (request) => {
    const admin = requireAdmin(request);
    if (!wechatPay) throw new ApiError('微信自动支付尚未配置。', 503);
    const { refundNo } = request.params as { refundNo: string };
    const remote = await wechatPay.queryRefund(refundNo);
    const status = remote.status === 'SUCCESS' ? 'succeeded' : remote.status === 'CLOSED' ? 'closed' : remote.status === 'ABNORMAL' ? 'failed' : 'processing';
    return { refund: commerce.updateRefundState(refundNo, status, { providerRefundId: remote.refund_id }, admin.id) };
  });

  app.post('/api/admin/orders/:id/confirm', async (request) => {
    const admin = requireAdmin(request);
    const { id } = request.params as { id: string };
    const body = bodyOf(request);
    return {
      order: commerce.confirmManualOrder(
        id,
        admin.id,
        stringValue(body.note, 'Admin note', false),
      ),
    };
  });

  app.post('/api/admin/orders/:id/simulate-payment', async (request) => {
    if (process.env.NODE_ENV === 'production') {
      throw new ApiError('生产环境不提供模拟支付接口。', 404);
    }
    const admin = requireAdmin(request);
    const { id } = request.params as { id: string };
    return { order: commerce.simulatePaidOrder(id, admin.id) };
  });

  app.post('/api/admin/orders/:id/cancel', async (request) => {
    const admin = requireAdmin(request);
    const { id } = request.params as { id: string };
    return {
      order: repository.cancelOrder(
        id,
        admin.id,
        stringValue(bodyOf(request).note, 'Cancellation note', false),
      ),
    };
  });

  app.post('/api/admin/users/:id/wallet-adjustment', async (request) => {
    const admin = requireAdmin(request);
    const { id } = request.params as { id: string };
    const body = bodyOf(request);
    return commerce.adjustPoints(
      id,
      integerValue(body.amount, 'Amount'),
      stringValue(body.reason, 'Reason'),
      admin.id,
    );
  });

  app.patch('/api/admin/users/:id/status', async (request) => {
    const admin = requireAdmin(request);
    const { id } = request.params as { id: string };
    const status = stringValue(bodyOf(request).status, 'Status');
    if (status !== 'active' && status !== 'frozen') throw new ApiError('状态只能是 active 或 frozen。');
    return { user: repository.setUserStatus(id, status, admin.id) };
  });

  app.put('/api/admin/users/:id/relay-key', async (request) => {
    const admin = requireAdmin(request);
    const { id } = request.params as { id: string };
    const body = bodyOf(request);
    const externalKeyId = stringValue(body.externalKeyId, 'External key ID');
    const rawKey = stringValue(body.key, 'Key', false);
    const encryptedKey = rawKey ? encryptSecret(rawKey, config.encryptionSecret) : undefined;
    return {
      relay: repository.bindRelayKey(id, externalKeyId, encryptedKey, admin.id),
    };
  });

  app.post('/api/admin/users/:id/relay-synced', async (request) => {
    const admin = requireAdmin(request);
    const { id } = request.params as { id: string };
    return {
      relay: repository.markRelaySynced(
        id,
        integerValue(bodyOf(request).syncedQuota, 'Synced quota'),
        admin.id,
      ),
    };
  });

  app.post('/api/admin/users/:id/relay-failed', async (request) => {
    const admin = requireAdmin(request);
    const { id } = request.params as { id: string };
    return {
      relay: repository.markRelayFailed(
        id,
        stringValue(bodyOf(request).error, 'Error'),
        admin.id,
      ),
    };
  });

  app.patch('/api/admin/products/:id', async (request) => {
    const admin = requireAdmin(request);
    const { id } = request.params as { id: string };
    const body = bodyOf(request);
    const patch: Record<string, string | number | boolean> = {};
    for (const field of ['name', 'description'] as const) {
      if (field in body) patch[field] = stringValue(body[field], field);
    }
    for (const field of [
      'priceCents',
      'membershipDays',
      'grantedSkillTasks',
      'grantedComputeCredits',
      'grantedAiPoints',
    ] as const) {
      if (field in body) patch[field] = integerValue(body[field], field);
    }
    if ('active' in body) {
      if (typeof body.active !== 'boolean') throw new ApiError('active must be a boolean.');
      patch.active = body.active;
    }
    return { product: repository.updateProduct(id, patch, admin.id) };
  });

  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith('/api/')) {
      return reply.code(404).send({ error: 'API route not found.' });
    }
    if (fs.existsSync(config.staticDirectory)) return reply.sendFile('index.html');
    return reply.code(404).send({ error: 'Frontend build was not found.' });
  });

  if (ownsDatabase) {
    app.addHook('onClose', async () => {
      database.close();
    });
  }

  return app;
}
