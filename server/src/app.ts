import fs from 'node:fs';
import path from 'node:path';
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
import { PublishedImageSkillRepository } from './publishedImageSkillRepository.js';
import { PaymentOrchestrator, normalizeWechatRefundStatus } from './paymentOrchestrator.js';
import { WechatPayClient } from './wechatPay.js';
import { deliverVerificationCode } from './verificationDelivery.js';
import { assertSafeProviderUrl, assertSafeRemoteAssetUrl } from './networkSecurity.js';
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

function inferAdminModelCapabilities(modelId: string) {
  const normalized = modelId.toLowerCase();
  const capabilities = new Set<string>();
  if (/(?:image|img|banana|flux|dall[-_]?e|qwen[-_]?image|seedream)/i.test(normalized)) capabilities.add('image');
  if (/(?:video|veo|sora|kling|seedance|wan[-_]?2|minimax[-_]?h3|grok[-_]?imagine)/i.test(normalized)) capabilities.add('video');
  if (/(?:audio|speech|tts|whisper|music|eleven)/i.test(normalized)) capabilities.add('audio');
  if (!capabilities.size || /(?:vision|vl|omni|multimodal)/i.test(normalized)) capabilities.add('text');
  return Array.from(capabilities);
}

function normalizeAdminModelList(payload: unknown) {
  const candidates = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object'
      ? ((payload as Record<string, unknown>).data ?? (payload as Record<string, unknown>).models ?? [])
      : [];
  if (!Array.isArray(candidates)) return [];
  return candidates.map((item) => {
    const modelId = typeof item === 'string'
      ? item.trim()
      : item && typeof item === 'object'
        ? String((item as Record<string, unknown>).id ?? (item as Record<string, unknown>).model ?? '').trim()
        : '';
    const displayName = item && typeof item === 'object'
      ? String((item as Record<string, unknown>).display_name ?? (item as Record<string, unknown>).name ?? modelId).trim()
      : modelId;
    return {
      modelId,
      displayName: displayName || modelId,
      capabilities: inferAdminModelCapabilities(modelId),
    };
  }).filter((item) => Boolean(item.modelId));
}

function isRetryableManagedUpstreamStatus(status: number) {
  return status === 408 || status === 425 || status === 429 || status >= 500;
}

type ManagedImagePayloadItem = {
  url?: string;
  b64_json?: string;
};

function normalizeImageReferenceText(value: string) {
  const clean = value.trim();
  if (!clean) return undefined;
  const dataUrl = clean.match(/data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=_-]+/i)?.[0];
  if (dataUrl) return { url: dataUrl } satisfies ManagedImagePayloadItem;
  const markdownUrl = clean.match(/!\[[^\]]*\]\(([^)]+)\)/)?.[1]?.trim();
  if (markdownUrl) return normalizeImageReferenceText(markdownUrl);
  const remoteUrl = clean.match(/https?:\/\/[^\s<>"')\]]+/i)?.[0];
  return remoteUrl ? { url: remoteUrl } satisfies ManagedImagePayloadItem : undefined;
}

function collectImagePayloadItems(
  value: unknown,
  seen = new Set<unknown>(),
  depth = 0,
): ManagedImagePayloadItem[] {
  if (depth > 10 || value === undefined || value === null) return [];
  if (typeof value === 'string') {
    const item = normalizeImageReferenceText(value);
    return item ? [item] : [];
  }
  if (typeof value !== 'object' || seen.has(value)) return [];
  seen.add(value);
  if (Array.isArray(value)) {
    return value.flatMap((item) => collectImagePayloadItems(item, seen, depth + 1));
  }

  const record = value as Record<string, unknown>;
  const mimeType = typeof record.mimeType === 'string'
    ? record.mimeType
    : typeof record.mime_type === 'string'
      ? record.mime_type
      : '';
  const items: ManagedImagePayloadItem[] = [];
  for (const [key, nested] of Object.entries(record)) {
    const normalizedKey = key.toLowerCase().replace(/[-_]/g, '');
    if (typeof nested === 'string') {
      if (normalizedKey === 'b64json' || normalizedKey === 'base64' || normalizedKey === 'base64image') {
        items.push({ b64_json: nested.trim() });
        continue;
      }
      if (normalizedKey === 'data' && /^image\//i.test(mimeType)) {
        const data = nested.trim();
        items.push(/^data:image\//i.test(data) ? { url: data } : { b64_json: data });
        continue;
      }
      if (normalizedKey === 'url' || normalizedKey === 'image' || normalizedKey === 'reference'
        || normalizedKey === 'mask' || normalizedKey === 'input' || normalizedKey === 'imageurl'
        || normalizedKey === 'dataurl' || normalizedKey === 'inlineimage') {
        const item = normalizeImageReferenceText(nested);
        if (item) items.push(item);
        continue;
      }
      // Gemini-compatible relays sometimes put the generated image in
      // message.content, output, or a plain data/images string instead of a
      // structured `url` field. Only URL/data-image/Markdown-like strings are
      // accepted here; ordinary explanatory text remains untouched.
      const item = normalizeImageReferenceText(nested);
      if (item) items.push(item);
      continue;
    }
    if (nested && typeof nested === 'object') {
      items.push(...collectImagePayloadItems(nested, seen, depth + 1));
    }
  }

  const deduped = new Map<string, ManagedImagePayloadItem>();
  for (const item of items) {
    const key = item.url ? `url:${item.url}` : `b64:${item.b64_json ?? ''}`;
    if (key.length > 4 && !deduped.has(key)) deduped.set(key, item);
  }
  return Array.from(deduped.values()).slice(0, 10);
}

function hasImagePayload(value: unknown): boolean {
  return collectImagePayloadItems(value).length > 0;
}

interface BufferedUpstreamBody {
  body: Buffer;
  interruption?: Error;
  completedEarly?: boolean;
}

async function readUpstreamBodyPreservingPartial(
  response: Response,
  shouldStop?: (body: Buffer) => boolean,
): Promise<BufferedUpstreamBody> {
  if (!response.body) return { body: Buffer.alloc(0) };
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      const buffered = Buffer.from(chunk.value);
      chunks.push(buffered);
      totalBytes += buffered.byteLength;
      if (shouldStop && shouldStop(Buffer.concat(chunks, totalBytes))) {
        await reader.cancel();
        return { body: Buffer.concat(chunks, totalBytes), completedEarly: true };
      }
    }
    return { body: Buffer.concat(chunks, totalBytes) };
  } catch (error) {
    return {
      body: Buffer.concat(chunks, totalBytes),
      interruption: error instanceof Error ? error : new Error('Upstream response body was interrupted.'),
    };
  } finally {
    reader.releaseLock();
  }
}

function parseJsonResponseBody(body: Buffer, contentType: string | null) {
  const text = body.toString('utf8').trim();
  if (!text || (!contentType?.includes('application/json') && !/^[{[]/.test(text))) return undefined;
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

function extractJsonStringField(text: string, field: string, searchFrom = 0) {
  const marker = `"${field}"`;
  let fieldIndex = text.indexOf(marker, searchFrom);
  while (fieldIndex >= 0) {
    const colonIndex = text.indexOf(':', fieldIndex + marker.length);
    if (colonIndex < 0) return undefined;
    let quoteIndex = colonIndex + 1;
    while (/\s/.test(text[quoteIndex] ?? '')) quoteIndex += 1;
    if (text[quoteIndex] !== '"') {
      fieldIndex = text.indexOf(marker, fieldIndex + marker.length);
      continue;
    }
    let escaped = false;
    for (let index = quoteIndex + 1; index < text.length; index += 1) {
      const character = text[index];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (character === '\\') {
        escaped = true;
        continue;
      }
      if (character === '"') {
        try {
          return JSON.parse(text.slice(quoteIndex, index + 1)) as string;
        } catch {
          break;
        }
      }
    }
    fieldIndex = text.indexOf(marker, fieldIndex + marker.length);
  }
  return undefined;
}

function imageContentTypeForBytes(body: Buffer) {
  if (body.length >= 8 && body.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  if (body.length >= 3 && body.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) {
    return 'image/jpeg';
  }
  if (body.length >= 6 && ['GIF87a', 'GIF89a'].includes(body.subarray(0, 6).toString('ascii'))) {
    return 'image/gif';
  }
  if (body.length >= 12 && body.subarray(0, 4).toString('ascii') === 'RIFF' && body.subarray(8, 12).toString('ascii') === 'WEBP') {
    return 'image/webp';
  }
  return undefined;
}

function normalizedManagedImagePayload(
  body: Buffer,
  contentType: string | null,
  parsed?: Record<string, unknown>,
) {
  const declaredImageType = contentType?.split(';')[0]?.trim().toLowerCase();
  const detectedImageType = imageContentTypeForBytes(body);
  if (detectedImageType || declaredImageType?.startsWith('image/')) {
    return { data: [{ b64_json: body.toString('base64') }] };
  }
  const images = collectImagePayloadItems(parsed ?? body.toString('utf8'));
  if (!images.length) return undefined;
  return {
    ...(parsed ?? {}),
    data: images,
  };
}

function managedChatImageRequestBody(
  input: Record<string, unknown>,
  model: string,
  uploadedImageDataUrls: string[],
) {
  const prompt = typeof input.prompt === 'string' && input.prompt.trim()
    ? input.prompt.trim()
    : 'Generate an image from the supplied instructions and reference images.';
  const referencedImages: ManagedImagePayloadItem[] = [
    ...uploadedImageDataUrls.map((url): ManagedImagePayloadItem => ({ url })),
    ...collectImagePayloadItems(input),
  ];
  const seen = new Set<string>();
  const images = referencedImages.filter((image) => {
    const key = image.url ? `url:${image.url}` : `b64:${image.b64_json ?? ''}`;
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const content = images.length
    ? [
      { type: 'text', text: prompt },
      ...images.map((image) => image.url
        ? { type: 'image_url', image_url: { url: image.url } }
        : { type: 'image_url', image_url: { url: `data:image/png;base64,${image.b64_json}` } }),
    ]
    : prompt;
  return {
    model,
    messages: [{ role: 'user', content }],
    stream: false,
  };
}

function isCompleteImageBytes(body: Buffer) {
  const contentType = imageContentTypeForBytes(body);
  if (contentType === 'image/png') {
    return body.subarray(Math.max(0, body.length - 16)).includes(Buffer.from('IEND', 'ascii'));
  }
  if (contentType === 'image/jpeg') return body.subarray(Math.max(0, body.length - 8)).includes(Buffer.from([0xff, 0xd9]));
  if (contentType === 'image/gif') return body[body.length - 1] === 0x3b;
  if (contentType === 'image/webp' && body.length >= 8) {
    const declaredLength = body.readUInt32LE(4) + 8;
    return declaredLength <= body.length;
  }
  return false;
}

function hasCompleteOpenAIImageResponse(body: Buffer, contentType: string | null) {
  if (contentType?.toLowerCase().startsWith('image/')) return isCompleteImageBytes(body);
  if (imageContentTypeForBytes(body)) return isCompleteImageBytes(body);
  const parsed = parseJsonResponseBody(body, contentType);
  if (hasImagePayload(parsed)) return true;
  const recovered = recoverInterruptedOpenAIImagePayload(body);
  if (!recovered) return false;
  const recoveredImage = (recovered as { data?: Array<{ url?: string; b64_json?: string }> }).data?.[0];
  if (recoveredImage?.url && (/^https?:\/\//i.test(recoveredImage.url) || /^data:image\//i.test(recoveredImage.url))) return true;
  if (recoveredImage?.b64_json) return isCompleteImageBytes(Buffer.from(recoveredImage.b64_json, 'base64'));
  const text = body.toString('utf8');
  const dataIndex = text.search(/"data"\s*:\s*\[/);
  const partialBase64 = dataIndex >= 0 ? readPartialBase64Image(text, dataIndex) : undefined;
  if (!partialBase64) return false;
  return isCompleteImageBytes(Buffer.from(partialBase64, 'base64'));
}

function readPartialBase64Image(text: string, searchFrom = 0) {
  for (const field of ['b64_json', 'base64']) {
    const marker = `"${field}"`;
    let fieldIndex = text.indexOf(marker, searchFrom);
    while (fieldIndex >= 0) {
      const colonIndex = text.indexOf(':', fieldIndex + marker.length);
      if (colonIndex < 0) break;
      let quoteIndex = colonIndex + 1;
      while (/\s/.test(text[quoteIndex] ?? '')) quoteIndex += 1;
      if (text[quoteIndex] !== '"') {
        fieldIndex = text.indexOf(marker, fieldIndex + marker.length);
        continue;
      }
      let value = '';
      for (let index = quoteIndex + 1; index < text.length; index += 1) {
        const character = text[index];
        if (/[A-Za-z0-9+/=_-]/.test(character)) {
          value += character;
          continue;
        }
        if (/\s/.test(character)) continue;
        break;
      }
      if (value) {
        const normalized = value.replaceAll('-', '+').replaceAll('_', '/');
        const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
        const decoded = Buffer.from(padded, 'base64');
        if (imageContentTypeForBytes(decoded)) return padded;
      }
      fieldIndex = text.indexOf(marker, fieldIndex + marker.length);
    }
  }
  return undefined;
}

function recoverInterruptedOpenAIImagePayload(body: Buffer) {
  const rawContentType = imageContentTypeForBytes(body);
  if (rawContentType) return { data: [{ b64_json: body.toString('base64') }] };
  const text = body.toString('utf8');
  const dataIndex = text.search(/"data"\s*:\s*\[/);
  if (dataIndex < 0) return undefined;
  const imageUrl = extractJsonStringField(text, 'url', dataIndex);
  if (imageUrl && (/^https?:\/\//i.test(imageUrl) || /^data:image\//i.test(imageUrl))) {
    return { data: [{ url: imageUrl }] };
  }
  const base64Image = extractJsonStringField(text, 'b64_json', dataIndex);
  if (base64Image) return { data: [{ b64_json: base64Image }] };
  const partialBase64Image = readPartialBase64Image(text, dataIndex);
  if (partialBase64Image) return { data: [{ b64_json: partialBase64Image }] };
  return undefined;
}

const MANAGED_IMAGE_UPSTREAM_TIMEOUT_MS = 600_000;
const MANAGED_IMAGE_DOWNLOAD_TIMEOUT_MS = 180_000;
const MANAGED_IMAGE_DOWNLOAD_MAX_BYTES = 64 * 1024 * 1024;
const MANAGED_IMAGE_DOWNLOAD_MAX_REDIRECTS = 5;

function managedUpstreamTimeoutMs(endpointPath: string, configuredTimeoutMs: number) {
  return endpointPath === 'images/generations' || endpointPath === 'images/edits'
    ? Math.max(configuredTimeoutMs, MANAGED_IMAGE_UPSTREAM_TIMEOUT_MS)
    : configuredTimeoutMs;
}

async function downloadManagedImage(rawUrl: string) {
  let currentUrl = await assertSafeRemoteAssetUrl(rawUrl);
  for (let redirectCount = 0; redirectCount <= MANAGED_IMAGE_DOWNLOAD_MAX_REDIRECTS; redirectCount += 1) {
    const response = await fetch(currentUrl, {
      redirect: 'manual',
      headers: { Accept: 'image/avif,image/webp,image/*,*/*;q=0.8' },
      signal: AbortSignal.timeout(MANAGED_IMAGE_DOWNLOAD_TIMEOUT_MS),
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location || redirectCount === MANAGED_IMAGE_DOWNLOAD_MAX_REDIRECTS) {
        throw new ApiError('远程图片重定向次数过多。', 502);
      }
      currentUrl = await assertSafeRemoteAssetUrl(new URL(location, currentUrl).toString());
      continue;
    }
    if (!response.ok) throw new ApiError(`远程图片下载失败（HTTP ${response.status}）。`, 502);
    const declaredLength = Number(response.headers.get('content-length') ?? 0);
    if (declaredLength > MANAGED_IMAGE_DOWNLOAD_MAX_BYTES) {
      throw new ApiError('远程图片超过 64 MB，无法载入运营工作台。', 413);
    }
    const body = Buffer.from(await response.arrayBuffer());
    if (body.byteLength > MANAGED_IMAGE_DOWNLOAD_MAX_BYTES) {
      throw new ApiError('远程图片超过 64 MB，无法载入运营工作台。', 413);
    }
    const contentType = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() || 'image/png';
    if (!contentType.startsWith('image/') && contentType !== 'application/octet-stream') {
      throw new ApiError('远程地址没有返回可识别的图片。', 502);
    }
    return { body, contentType: contentType === 'application/octet-stream' ? 'image/png' : contentType };
  }
  throw new ApiError('远程图片下载失败。', 502);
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
  const publishedImageSkills = new PublishedImageSkillRepository(database);
  const configuredAdmin = repository.ensureAdmin(config.adminEmail, config.adminPassword);
  commerce.ensureLegacyProvider(config.relayBaseUrl);
  const wechatPayReady = WechatPayClient.isReady(config);
  const wechatPay = wechatPayReady ? new WechatPayClient(config) : null;
  const payments = wechatPay
    ? new PaymentOrchestrator(repository, commerce, wechatPay, {
        mchId: config.wechatPayMchId,
        appId: config.wechatPayAppId,
      })
    : null;

  const app = Fastify({
    logger: options.logger ?? process.env.NODE_ENV !== 'test',
    // The production port is bound to host loopback. Trust only loopback/private
    // reverse-proxy hops; Nginx overwrites X-Forwarded-For with $remote_addr.
    trustProxy: isTrustedReverseProxy,
    bodyLimit: 30 * 1024 * 1024,
  });
  const seededImageSkills = publishedImageSkills.importSeedFile(
    config.publishedImageSkillsSeedPath,
    configuredAdmin.id,
  );
  if (!seededImageSkills.skipped
    && (seededImageSkills.created > 0 || seededImageSkills.updated > 0)) {
    app.log.info({
      created: seededImageSkills.created,
      updated: seededImageSkills.updated,
      unchanged: seededImageSkills.unchanged,
      seedPath: seededImageSkills.seedPath,
    }, 'Imported deployable image Skill seed.');
  }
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
  let paymentReconciliationRunning = false;
  const reconcilePayments = async () => {
    if (!payments || paymentReconciliationRunning) return;
    paymentReconciliationRunning = true;
    try {
      await payments.reconcileExpiredOrders((error, orderId) => {
        app.log.error({ error, orderId }, 'Failed to reconcile an expired WeChat order.');
      });
      await payments.reconcileRefunds((error, refundNo) => {
        app.log.error({ error, refundNo }, 'Failed to reconcile a WeChat refund.');
      });
    } finally {
      paymentReconciliationRunning = false;
    }
  };
  const paymentReconciliationTimer = setInterval(() => void reconcilePayments(), 60_000);
  paymentReconciliationTimer.unref();
  app.addHook('onClose', async () => clearInterval(paymentReconciliationTimer));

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
    if (!request.url.startsWith('/api/payments/wechat/notify')
      && !request.url.startsWith('/api/payments/wechat/refund-notify')) return payload;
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

  function isLoopbackRequest(request: FastifyRequest) {
    const address = request.ip.replace(/^::ffff:/i, '');
    if (address !== '127.0.0.1' && address !== '::1') return false;
    const origin = String(request.headers.origin ?? '').trim();
    if (!origin) return true;
    try {
      const hostname = new URL(origin).hostname;
      return hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '[::1]';
    } catch {
      return false;
    }
  }

  function issueSession(
    request: FastifyRequest,
    reply: FastifyReply,
    userId: string,
    authMethod: 'password' | 'verification-code' | 'local-development' = 'password',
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
    const emailCodeAvailable = Boolean(
      config.authEmailWebhookUrl
        || config.authSmtpHost
        || config.authExposeDevelopmentCodes,
    );
    const phoneCodeAvailable = Boolean(config.authSmsWebhookUrl || config.authExposeDevelopmentCodes);

    return {
      customerServiceWechat: config.customerServiceWechat,
      customerServiceQrUrl: config.customerServiceQrUrl,
      checkoutMode: wechatPayReady ? 'automatic' : 'manual',
      managedImageChannelAvailable,
      automaticPaymentReady: wechatPayReady,
      emailCodeAvailable,
      phoneCodeAvailable,
      phoneLoginAvailable: phoneCodeAvailable,
      phoneRegistrationAvailable: phoneCodeAvailable && config.authPhoneRegistrationEnabled,
      passwordRegistrationAvailable: config.authPasswordRegistrationEnabled,
    };
  });

  app.get('/api/products', async () => ({ products: repository.listProducts() }));
  app.get('/api/ai/catalog', async (request) => {
    const user = resolveUser(request);
    return commerce.publicAiCatalog(user?.role === 'admin' ? user.id : undefined);
  });

  app.post('/api/ai/quotes', async (request, reply) => {
    const user = requireUser(request);
    const body = bodyOf(request);
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const chargeCategories = new Set(['skill_reasoning', 'image_generation', 'video_generation', 'audio_generation']);
    const items = rawItems.map((raw, index) => {
      const item = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
      const chargeCategory = String(item.chargeCategory ?? '');
      const providerMode = String(item.providerMode ?? 'platform');
      if (!chargeCategories.has(chargeCategory)) throw new ApiError(`第 ${index + 1} 个报价项目的计费分类无效。`, 400);
      if (providerMode !== 'platform') {
        throw new ApiError('运营工作台只能使用平台托管模型；画布自定义服务不参与运营积分报价。', 400);
      }
      return {
        itemKey: stringValue(item.itemKey, 'Item key'),
        chargeCategory: chargeCategory as 'skill_reasoning' | 'image_generation' | 'video_generation' | 'audio_generation',
        providerMode: 'platform' as const,
        requestedModel: typeof item.requestedModel === 'string' ? item.requestedModel : undefined,
        endpointPath: typeof item.endpointPath === 'string' ? item.endpointPath : undefined,
        units: Number(item.units ?? 1),
        inputTokens: Number(item.inputTokens) || undefined,
        maxOutputTokens: Number(item.maxOutputTokens) || undefined,
        characters: Number(item.characters) || undefined,
      };
    });
    const run = commerce.quoteSkillRun({
      userId: user.id,
      referenceKey: stringValue(body.referenceKey, 'Reference key'),
      items,
    });
    return reply.code(201).send({ run });
  });

  app.get('/api/ai/skill-runs/:id', async (request) => {
    const user = requireUser(request);
    const { id } = request.params as { id: string };
    const run = commerce.skillRunForUser(id, user.id);
    if (!run) throw new ApiError('Skill 运行记录不存在。', 404);
    return { run };
  });

  app.get('/api/ai/skill-runs', async (request) => {
    const user = requireUser(request);
    return { runs: commerce.listSkillRunsForUser(user.id) };
  });

  app.post('/api/ai/skill-runs/:id/reserve', async (request) => {
    const user = requireUser(request);
    const { id } = request.params as { id: string };
    return { run: commerce.reserveSkillRun(id, user.id) };
  });

  app.post('/api/ai/skill-runs/:id/cancel', async (request) => {
    const user = requireUser(request);
    const { id } = request.params as { id: string };
    return { run: commerce.cancelSkillRun(id, user.id) };
  });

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

  app.post('/api/auth/local-session', async (request, reply) => {
    if (!config.localAutoLoginEnabled || !isLoopbackRequest(request)) {
      throw new ApiError('Local automatic sign-in is unavailable.', 404);
    }
    issueSession(request, reply, configuredAdmin.id, 'local-development');
    repository.recordAuthEvent({
      userId: configuredAdmin.id,
      eventType: 'login.local',
      result: 'success',
      ...requestAuthMetadata(request),
    });
    return { user: repository.getPublicUser(configuredAdmin.id) };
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
    if (channel === 'phone' && purpose === 'register' && !config.authPhoneRegistrationEnabled) {
      throw new ApiError('Phone registration is not available.', 403);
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
    if (!user
      && challenge.channel === 'phone'
      && challenge.purpose === 'register'
      && !config.authPhoneRegistrationEnabled) {
      throw new ApiError('Phone registration is not available.', 403);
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

  app.get('/api/canvas/ai/providers', async (request) => {
    const user = requireUser(request);
    return { providers: commerce.userAiProviders(user.id) };
  });

  app.post('/api/canvas/ai/providers', async (request, reply) => {
    const user = requireUser(request);
    const body = bodyOf(request);
    const rawKey = stringValue(body.apiKey, 'API Key');
    if (typeof body.baseUrl === 'string') await assertSafeProviderUrl(body.baseUrl);
    const provider = commerce.createUserAiProvider(
      user.id,
      body,
      encryptSecret(rawKey, config.encryptionSecret),
    );
    return reply.code(201).send({ provider });
  });

  app.patch('/api/canvas/ai/providers/:id', async (request) => {
    const user = requireUser(request);
    const { id } = request.params as { id: string };
    const body = bodyOf(request);
    if (typeof body.baseUrl === 'string') await assertSafeProviderUrl(body.baseUrl);
    const rawKey = stringValue(body.apiKey, 'API Key', false);
    return {
      provider: commerce.updateUserAiProvider(
        user.id,
        id,
        body,
        rawKey ? encryptSecret(rawKey, config.encryptionSecret) : undefined,
      ),
    };
  });

  app.delete('/api/canvas/ai/providers/:id', async (request, reply) => {
    const user = requireUser(request);
    const { id } = request.params as { id: string };
    commerce.deleteUserAiProvider(user.id, id);
    return reply.code(204).send();
  });

  app.post('/api/canvas/ai/providers/:id/test', async (request) => {
    const user = requireUser(request);
    const { id } = request.params as { id: string };
    const provider = commerce.userAiProviderCredential(user.id, id);
    const baseUrl = String(provider.base_url).replace(/\/+$/, '');
    await assertSafeProviderUrl(baseUrl);
    const modelsUrl = /\/v1$/i.test(baseUrl) ? `${baseUrl}/models` : `${baseUrl}/v1/models`;
    const startedAt = Date.now();
    const response = await fetch(modelsUrl, {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${decryptSecret(String(provider.encrypted_api_key), config.encryptionSecret)}`,
      },
      signal: AbortSignal.timeout(Math.min(Number(provider.timeout_ms), 30_000)),
    });
    await response.body?.cancel();
    if (!response.ok) throw new ApiError(`连接测试失败：上游模型目录返回 HTTP ${response.status}`, 502);
    return { ok: true, latencyMs: Date.now() - startedAt };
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
    const order = repository.createOrder(
      user.id,
      productId,
      customerNote,
      wechatPayReady ? 'wechat-native' : 'manual-transfer',
    );
    return reply.code(201).send({ order });
  });

  app.post('/api/payments/wechat/native/:orderId', async (request) => {
    const user = requireUser(request);
    if (!payments) throw new ApiError('微信自动支付尚未配置，请使用人工收款通道。', 503);
    const { orderId } = request.params as { orderId: string };
    const checkout = await payments.createNativeCheckout(user.id, orderId);
    return {
      channel: 'wechat-native',
      qrCodeDataUrl: await QRCode.toDataURL(checkout.codeUrl, {
        width: 320,
        margin: 2,
        errorCorrectionLevel: 'M',
      }),
      expiresAt: checkout.expiresAt,
      orderNo: checkout.orderNo,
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

  app.post('/api/payments/wechat/refund-notify', async (request, reply) => {
    if (!wechatPay) throw new ApiError('微信退款回调未启用。', 503);
    const rawBody = (request as FastifyRequest & { rawBody?: Buffer }).rawBody;
    if (!rawBody) throw new ApiError('微信退款回调原始报文缺失。');
    const notification = wechatPay.verifyAndDecryptRefundNotification(rawBody, {
      timestamp: request.headers['wechatpay-timestamp'] as string | undefined,
      nonce: request.headers['wechatpay-nonce'] as string | undefined,
      signature: request.headers['wechatpay-signature'] as string | undefined,
      serial: request.headers['wechatpay-serial'] as string | undefined,
    });
    const refund = notification.refund;
    if (refund.mchid !== config.wechatPayMchId) throw new ApiError('微信退款回调商户身份不匹配。');
    const refundStatus = normalizeWechatRefundStatus(refund.refund_status);
    commerce.processVerifiedRefundEvent({
      eventId: notification.eventId,
      payloadHash: notification.payloadHash,
      refundNo: refund.out_refund_no,
      orderNo: refund.out_trade_no,
      providerRefundId: refund.refund_id,
      amountCents: refund.amount.refund,
      status: refundStatus,
      error: refundStatus === 'failed' ? '微信支付退款回调报告异常状态。' : undefined,
      errorCode: refundStatus === 'failed' ? 'ABNORMAL' : undefined,
    });
    return reply.code(200).send({ code: 'SUCCESS', message: '成功' });
  });

  app.get('/api/payments/wechat/order/:orderId', async (request) => {
    const user = requireUser(request);
    if (!payments) throw new ApiError('微信自动支付尚未配置。', 503);
    const { orderId } = request.params as { orderId: string };
    return payments.refreshOrder(orderId, user.id);
  });

  app.post('/api/payments/wechat/order/:orderId/close', async (request) => {
    const user = requireUser(request);
    if (!payments) throw new ApiError('微信自动支付尚未配置。', 503);
    const { orderId } = request.params as { orderId: string };
    return payments.cancelOrder(orderId, { userId: user.id, actorUserId: user.id });
  });

  app.post('/api/orders/:orderId/cancel', async (request) => {
    const user = requireUser(request);
    const { orderId } = request.params as { orderId: string };
    const order = repository.getOrder(orderId) as { user_id?: string; checkout_channel?: string } | undefined;
    if (!order || order.user_id !== user.id) throw new ApiError('订单不存在。', 404);
    if (order.checkout_channel === 'wechat-native') {
      if (!payments) throw new ApiError('微信支付状态暂时无法确认，请稍后重试。', 503);
      return payments.cancelOrder(orderId, { userId: user.id, actorUserId: user.id });
    }
    return {
      state: 'cancelled',
      order: repository.cancelOrder(orderId, user.id, '用户主动取消待支付订单。'),
    };
  });

  app.post('/api/orders/:orderId/switch-to-manual', async (request) => {
    const user = requireUser(request);
    if (!payments) throw new ApiError('微信支付状态暂时无法确认，不能切换为人工付款。', 503);
    const { orderId } = request.params as { orderId: string };
    return payments.switchToManual(orderId, user.id);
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
    const encryptedKey = job.encrypted_api_key;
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
    const statusBaseUrl = job.base_url.replace(/\/+$/, '');
    try {
      await assertSafeProviderUrl(statusBaseUrl);
    } catch (error) {
      commerce.settleManagedJob(job.id, false, error instanceof Error ? error.message : '模型服务地址不安全。');
      throw error;
    }
    const baseIncludesV1 = /\/v1$/i.test(statusBaseUrl);
    const statusPath = (configuredTemplate
      ? configuredTemplate.replaceAll('{id}', encodedProviderJobId)
      : baseIncludesV1 ? defaultStatusPath : `v1/${defaultStatusPath}`
    ).replace(/^\/+/, '');
    if (!statusPath || /^https?:/i.test(statusPath)) {
      throw new ApiError('模型状态查询路径配置不正确。', 500);
    }
    const upstream = await fetch(`${statusBaseUrl}/${statusPath}`, {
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

  app.post('/api/canvas/custom/*', async (request, reply) => {
    const user = requireUser(request);
    const wildcard = (request.params as { '*': string })['*'].replace(/^\/+|v1\//g, '');
    const authorization = typeof request.headers.authorization === 'string'
      ? request.headers.authorization.trim()
      : '';
    const providerId = authorization.match(/^Bearer\s+canvas-provider:([a-f0-9-]{20,})$/i)?.[1] ?? '';
    if (!providerId) throw new ApiError('缺少有效的画布自定义服务标识。', 401);
    const provider = commerce.userAiProviderCredential(user.id, providerId);
    const endpointPath = String(provider.endpoint_path);
    const capability = String(provider.capability);
    const allowedPaths = capability === 'image'
      ? new Set(['images/generations', 'images/edits'])
      : new Set([endpointPath]);
    if (!allowedPaths.has(wildcard)) throw new ApiError('请求路径与画布自定义服务能力不一致。', 400);
    const baseUrl = String(provider.base_url).replace(/\/+$/, '');
    await assertSafeProviderUrl(baseUrl);
    const isMultipart = typeof (request as FastifyRequest & { isMultipart?: () => boolean }).isMultipart === 'function'
      && Boolean((request as FastifyRequest & { isMultipart: () => boolean }).isMultipart());
    let upstreamBody: string | FormData;
    if (isMultipart) {
      const formData = new FormData();
      const parts = (request as FastifyRequest & { parts: () => AsyncIterableIterator<any> }).parts();
      for await (const part of parts) {
        if (part.type === 'file') {
          const buffer = await part.toBuffer();
          formData.append(part.fieldname, new Blob([Uint8Array.from(buffer)], { type: part.mimetype }), part.filename);
        } else if (part.fieldname !== 'model') {
          formData.append(part.fieldname, String(part.value ?? ''));
        }
      }
      formData.set('model', String(provider.model_id));
      upstreamBody = formData;
    } else {
      upstreamBody = JSON.stringify({ ...bodyOf(request), model: String(provider.model_id) });
    }
    const baseIncludesV1 = /\/v1$/i.test(baseUrl);
    const upstreamPath = baseIncludesV1 ? wildcard : `v1/${wildcard}`;
    const headers: Record<string, string> = {
      Accept: request.headers.accept ?? 'application/json',
      Authorization: `Bearer ${decryptSecret(String(provider.encrypted_api_key), config.encryptionSecret)}`,
      'X-Canvas-User': user.id,
      'X-Canvas-Billing-Mode': 'canvas-custom',
    };
    if (!isMultipart) headers['Content-Type'] = 'application/json';
    const upstream = await fetch(`${baseUrl}/${upstreamPath}`, {
      method: 'POST',
      headers,
      body: upstreamBody,
      signal: AbortSignal.timeout(Number(provider.timeout_ms)),
    });
    const responseBody = Buffer.from(await upstream.arrayBuffer());
    const contentType = upstream.headers.get('content-type');
    if (contentType) reply.header('Content-Type', contentType);
    reply.header('Cache-Control', 'no-store');
    reply.header('X-AI-Points-Charged', '0');
    reply.header('X-AI-Billing-Mode', 'canvas-custom');
    return reply.code(upstream.status).send(responseBody);
  });

  app.get('/api/managed/image-proxy', async (request, reply) => {
    requireUser(request);
    const query = request.query as { url?: string };
    const rawUrl = typeof query.url === 'string' ? query.url.trim() : '';
    if (!rawUrl) throw new ApiError('缺少远程图片地址。', 400);
    const image = await downloadManagedImage(rawUrl);
    reply.header('Content-Type', image.contentType);
    reply.header('Cache-Control', 'private, no-store');
    reply.header('X-Content-Type-Options', 'nosniff');
    return reply.send(image.body);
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
    const uploadedImageDataUrls: string[] = [];
    if (isMultipart) {
      const formData = new FormData();
      const parts = (request as FastifyRequest & { parts: () => AsyncIterableIterator<any> }).parts();
      const fields: Record<string, unknown> = {};
      for await (const part of parts) {
        if (part.type === 'file') {
          const buffer = await part.toBuffer();
          const mimeType = String(part.mimetype || 'application/octet-stream').toLowerCase();
          formData.append(part.fieldname, new Blob([Uint8Array.from(buffer)], { type: mimeType }), part.filename);
          if (/^image\//i.test(mimeType) && /(?:image|reference|input|mask)/i.test(String(part.fieldname))) {
            uploadedImageDataUrls.push(`data:${mimeType};base64,${buffer.toString('base64')}`);
          }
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
    const skillRunHeader = request.headers['x-skill-run-id'];
    const skillRunItemHeader = request.headers['x-skill-run-item-key'];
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
      skillRunId: typeof skillRunHeader === 'string' && skillRunHeader.trim()
        ? skillRunHeader.trim().slice(0, 100)
        : undefined,
      skillRunItemKey: typeof skillRunItemHeader === 'string' && skillRunItemHeader.trim()
        ? skillRunItemHeader.trim().slice(0, 100)
        : undefined,
    });
    const search = request.url.includes('?') ? request.url.slice(request.url.indexOf('?')) : '';
    const runtimeProviders = reservation.runtimeProviders ?? [reservation.runtimeProvider];
    let lastError: unknown;
    for (let providerIndex = 0; providerIndex < runtimeProviders.length; providerIndex += 1) {
      const provider = runtimeProviders[providerIndex];
      const hasBackup = providerIndex < runtimeProviders.length - 1;
      const runtimeModelId = String(provider.model_id || reservation.model.model_id || requestedModel).trim();
      const imageResponseExpected = reservation.model.capability === 'image'
        || endpointPath === 'images/generations'
        || endpointPath === 'images/edits';
      // Older tabs can keep an Images/Edit request body after the administrator
      // has switched Nano Banana to Chat Image. The binding is authoritative:
      // rebuild the request here so stale UI state cannot drop its references.
      const forceChatImageRoute = imageResponseExpected
        && provider.request_protocol === 'openai-chat'
        && endpointPath !== 'chat/completions';
      const effectiveEndpointPath = forceChatImageRoute ? 'chat/completions' : endpointPath;
      const effectiveWildcard = wildcard.startsWith('v1/')
        ? `v1/${effectiveEndpointPath}`
        : effectiveEndpointPath;
      const attemptBody = { ...body, model: runtimeModelId };
      const attemptUpstreamBody: string | FormData = forceChatImageRoute
        ? JSON.stringify(managedChatImageRequestBody(body, runtimeModelId, uploadedImageDataUrls))
        : isMultipart
          ? (() => {
            const formData = upstreamBody as FormData;
            formData.set('model', runtimeModelId);
            return formData;
          })()
          : JSON.stringify(attemptBody);
      let upstreamResponded = false;
      let finalSettled = false;
      try {
        const encryptedKey = provider.encrypted_api_key;
        if (!encryptedKey) throw new ApiError('AI 服务密钥尚未配置。', 503);
        const rawKey = decryptSecret(encryptedKey, config.encryptionSecret);
        const baseUrl = provider.base_url.replace(/\/+$/, '');
        const baseIncludesV1 = /\/v1$/i.test(baseUrl);
        const upstreamPath = baseIncludesV1 ? effectiveWildcard.replace(/^v1\//i, '') : effectiveWildcard;
        await assertSafeProviderUrl(baseUrl);
        const upstreamHeaders: Record<string, string> = {
          Accept: request.headers.accept ?? 'application/json',
          ...(imageResponseExpected ? { 'Accept-Encoding': 'identity' } : {}),
          Authorization: `Bearer ${rawKey}`,
          'X-Canvas-User': user.id,
          'X-Canvas-AI-Job': reservation.jobId,
          'Idempotency-Key': reservation.jobId,
        };
        if (!isMultipart) upstreamHeaders['Content-Type'] = 'application/json';
        const upstream = await fetch(`${baseUrl}/${upstreamPath}${search}`, {
          method: 'POST',
          headers: upstreamHeaders,
          body: attemptUpstreamBody,
          signal: AbortSignal.timeout(managedUpstreamTimeoutMs(effectiveEndpointPath, provider.timeout_ms)),
        });
        upstreamResponded = upstream.ok;
        const bufferedResponse = await readUpstreamBodyPreservingPartial(
          upstream,
          imageResponseExpected
            ? (partialBody) => hasCompleteOpenAIImageResponse(partialBody, upstream.headers.get('content-type'))
            : undefined,
        );
        let responseBody = bufferedResponse.body;
        let responseContentType = upstream.headers.get('content-type');
        let responseJson = parseJsonResponseBody(responseBody, responseContentType);
        const normalizedPayload = imageResponseExpected
          ? normalizedManagedImagePayload(responseBody, responseContentType, responseJson)
          : undefined;
        if (normalizedPayload) {
          responseJson = normalizedPayload;
          responseBody = Buffer.from(JSON.stringify(normalizedPayload));
          responseContentType = 'application/json';
        }
        if (bufferedResponse.interruption || bufferedResponse.completedEarly) {
          if (upstream.ok && imageResponseExpected && !hasImagePayload(responseJson)) {
            const recoveredPayload = recoverInterruptedOpenAIImagePayload(responseBody);
            if (recoveredPayload) {
              responseJson = recoveredPayload;
              responseBody = Buffer.from(JSON.stringify(recoveredPayload));
              responseContentType = 'application/json';
            }
          }
          const preservedUsableResponse = !upstream.ok
            ? Boolean(responseJson)
            : imageResponseExpected
              ? hasImagePayload(responseJson)
              : Boolean(responseJson);
          if (!preservedUsableResponse) {
            throw new ApiError(
              `中转站已响应，但图片结果回传连接中断（已接收 ${responseBody.byteLength} 字节）。请在中转站检查结果返回格式或下载链路。`,
              502,
            );
          }
          request.log.warn({
            err: bufferedResponse.interruption,
            jobId: reservation.jobId,
            receivedBytes: bufferedResponse.body.byteLength,
            completedEarly: bufferedResponse.completedEarly,
          }, bufferedResponse.completedEarly
            ? 'Stopped reading a managed image response after a complete image payload arrived.'
            : 'Recovered a usable managed AI response after the upstream body connection was interrupted.');
          reply.header('X-AI-Upstream-Response-Recovered', '1');
        }
        if (!upstream.ok && hasBackup && isRetryableManagedUpstreamStatus(upstream.status)) {
          const error = `上游模型返回 HTTP ${upstream.status}`;
          commerce.switchManagedJobProvider(reservation.jobId, runtimeProviders[providerIndex + 1], {
            status: upstream.status,
            error,
          }, provider);
          continue;
        }
        const taskStatus = String(responseJson?.status ?? '').toLowerCase();
        const pending = upstream.ok && (
          upstream.status === 202 || ['queued', 'pending', 'running', 'in_progress'].includes(taskStatus)
        );
        const missingImagePayload = imageResponseExpected
          ? upstream.ok && !pending && !hasImagePayload(responseJson)
          : false;
        if (missingImagePayload && hasBackup) {
          const error = '上游图片接口返回 HTTP 200，但响应中没有可识别的图片数据。';
          commerce.switchManagedJobProvider(reservation.jobId, runtimeProviders[providerIndex + 1], {
            status: 502,
            error,
          }, provider);
          continue;
        }
        const requestSucceeded = upstream.ok && !missingImagePayload;
        const returnedBody = missingImagePayload
          ? Buffer.from(JSON.stringify({
            error: {
              message: '上游图片接口返回成功，但没有返回图片数据。请检查该模型绑定的图片请求协议和中转站响应格式。',
              code: 'image_payload_missing',
            },
          }))
          : responseBody;
        const usagePayload = responseJson?.usage && typeof responseJson.usage === 'object'
          ? responseJson.usage as Record<string, unknown>
          : {};
        if (pending) {
          const providerJobId = String(responseJson?.id ?? responseJson?.task_id ?? '');
          if (!providerJobId) throw new ApiError('上游异步任务没有返回可查询的任务 ID，预扣积分已退回。', 502);
          commerce.markManagedJobPending(reservation.jobId, providerJobId);
        } else {
          finalSettled = true;
          commerce.settleManagedJob(
            reservation.jobId,
            requestSucceeded,
            requestSucceeded ? '' : missingImagePayload
              ? '上游图片接口返回成功，但没有返回图片数据。'
              : `上游模型返回 HTTP ${upstream.status}`,
            {
              inputTokens: Number(usagePayload.prompt_tokens ?? usagePayload.input_tokens ?? 0) || undefined,
              outputTokens: Number(usagePayload.completion_tokens ?? usagePayload.output_tokens ?? 0) || undefined,
              units: endpointPath === 'images/generations' || endpointPath === 'images/edits'
                ? Number(body.n ?? 1)
                : undefined,
            },
          );
        }
        const contentType = missingImagePayload ? 'application/json' : responseContentType;
        if (contentType) reply.header('Content-Type', contentType);
        reply.header('Cache-Control', 'no-store');
        reply.header('X-AI-Points-Charged', pending ? 'pending' : requestSucceeded ? String(reservation.points) : '0');
        reply.header('X-AI-Job-Id', reservation.jobId);
        reply.header('X-AI-Relay-Role', provider.role);
        if (forceChatImageRoute) reply.header('X-AI-Image-Protocol-Corrected', 'openai-chat');
        return reply.code(missingImagePayload ? 502 : upstream.status).send(returnedBody);
      } catch (error) {
        lastError = error;
        const retryableError = error instanceof ApiError
          ? error.statusCode >= 500
          : error instanceof Error;
        if (!finalSettled && !upstreamResponded && hasBackup && retryableError) {
          commerce.switchManagedJobProvider(reservation.jobId, runtimeProviders[providerIndex + 1], {
            status: error instanceof ApiError ? error.statusCode : undefined,
            error: error instanceof Error ? error.message : '上游模型请求失败。',
          }, provider);
          continue;
        }
        if (!finalSettled) {
          finalSettled = true;
          commerce.settleManagedJob(
            reservation.jobId,
            false,
            error instanceof Error ? error.message : '上游模型请求失败。',
          );
        }
        throw error;
      }
    }
    commerce.settleManagedJob(
      reservation.jobId,
      false,
      lastError instanceof Error ? lastError.message : '上游模型请求失败。',
    );
    throw lastError instanceof Error ? lastError : new ApiError('上游模型请求失败。', 502);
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

  app.get('/api/operations/image-skills', async () => ({
    skills: publishedImageSkills.listPublicDefinitions(),
  }));

  app.get('/api/admin/image-skills', async (request) => {
    requireAdmin(request);
    return { skills: publishedImageSkills.listAdminSkills() };
  });

  app.put('/api/admin/image-skills/:id', async (request) => {
    const admin = requireAdmin(request);
    const { id } = request.params as { id: string };
    const body = bodyOf(request);
    const skill = body.skill && typeof body.skill === 'object' ? body.skill as Record<string, unknown> : {};
    if (skill.id !== id) throw new ApiError('路径中的 Skill ID 与内容 ID 不一致。', 400);
    const saved = publishedImageSkills.upsert(skill, admin.id);
    const seed = publishedImageSkills.writeSeedFile(config.publishedImageSkillsSeedPath);
    return { skill: saved, seed };
  });

  app.delete('/api/admin/image-skills/:id', async (request) => {
    const admin = requireAdmin(request);
    const { id } = request.params as { id: string };
    const skill = publishedImageSkills.unpublish(id, admin.id);
    const seed = publishedImageSkills.writeSeedFile(config.publishedImageSkillsSeedPath);
    return { skill, seed };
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
    const query = request.query as { orderNo?: string };
    return { orders: repository.listOrders(undefined, typeof query.orderNo === 'string' ? query.orderNo : '') };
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

  app.get('/api/admin/products/audit', async (request) => {
    requireAdmin(request);
    return { audits: repository.listProductAudit() };
  });

  app.get('/api/admin/ai/config', async (request) => {
    const admin = requireAdmin(request);
    return commerce.aiConfiguration(admin.id);
  });

  app.patch('/api/admin/ai/settings', async (request) => {
    const admin = requireAdmin(request);
    return { settings: commerce.updateAiSettings(bodyOf(request), admin.id) };
  });

  app.get('/api/admin/ai/jobs', async (request) => {
    requireAdmin(request);
    return { jobs: commerce.adminAiJobs() };
  });

  app.post('/api/admin/ai/personal-providers', async (request, reply) => {
    const admin = requireAdmin(request);
    const body = bodyOf(request);
    if (typeof body.baseUrl === 'string' && body.baseUrl.trim()) await assertSafeProviderUrl(body.baseUrl.trim());
    const rawKey = stringValue(body.apiKey, 'API Key', false);
    return reply.code(201).send({
      provider: commerce.createAdminAiProvider(body, rawKey ? encryptSecret(rawKey, config.encryptionSecret) : undefined, admin.id),
    });
  });

  app.patch('/api/admin/ai/personal-providers/:id', async (request) => {
    const admin = requireAdmin(request);
    const { id } = request.params as { id: string };
    const body = bodyOf(request);
    if (typeof body.baseUrl === 'string' && body.baseUrl.trim()) await assertSafeProviderUrl(body.baseUrl.trim());
    const rawKey = stringValue(body.apiKey, 'API Key', false);
    return {
      provider: commerce.updateAdminAiProvider(
        id,
        body,
        rawKey ? encryptSecret(rawKey, config.encryptionSecret) : undefined,
        admin.id,
      ),
    };
  });

  app.delete('/api/admin/ai/personal-providers/:id', async (request) => {
    const admin = requireAdmin(request);
    const { id } = request.params as { id: string };
    commerce.deleteAdminAiProvider(id, admin.id);
    return { ok: true };
  });

  app.post('/api/admin/ai/personal-providers/:id/test', async (request) => {
    const admin = requireAdmin(request);
    const { id } = request.params as { id: string };
    const provider = commerce.adminAiProviderCredential(id, admin.id);
    const baseUrl = provider.base_url.replace(/\/+$/, '');
    await assertSafeProviderUrl(baseUrl);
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
    if (!response.ok) throw new ApiError(`专属中转连接测试失败（HTTP ${response.status}）。`, 502);
    return { ok: true, latencyMs: Date.now() - startedAt };
  });

  app.post('/api/admin/ai/personal-providers/:id/models/sync', async (request) => {
    const admin = requireAdmin(request);
    const { id } = request.params as { id: string };
    const provider = commerce.adminAiProviderCredential(id, admin.id);
    const baseUrl = provider.base_url.replace(/\/+$/, '');
    await assertSafeProviderUrl(baseUrl);
    const modelsUrl = /\/v1$/i.test(baseUrl) ? `${baseUrl}/models` : `${baseUrl}/v1/models`;
    const response = await fetch(modelsUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${decryptSecret(provider.encrypted_api_key!, config.encryptionSecret)}`,
      },
      signal: AbortSignal.timeout(Math.min(provider.timeout_ms, 30_000)),
    });
    const payload = await response.json().catch(() => undefined);
    if (!response.ok) throw new ApiError(`模型同步失败（HTTP ${response.status}）。`, 502);
    const models = normalizeAdminModelList(payload);
    return { models: commerce.syncAdminAiProviderModels(id, models, admin.id) };
  });

  app.post('/api/admin/ai/personal-providers/:id/models', async (request, reply) => {
    const admin = requireAdmin(request);
    const { id } = request.params as { id: string };
    return reply.code(201).send({
      model: commerce.addAdminAiProviderModel(id, bodyOf(request), admin.id),
    });
  });

  app.patch('/api/admin/ai/personal-routes/:capability', async (request) => {
    const admin = requireAdmin(request);
    const { capability } = request.params as { capability: string };
    const body = bodyOf(request);
    const providerId = typeof body.providerId === 'string' && body.providerId.trim() ? body.providerId.trim() : null;
    return {
      routes: commerce.setAdminAiRoute(
        admin.id,
        capability,
        providerId,
        body.enabled !== false,
        typeof body.upstreamModelId === 'string' ? body.upstreamModelId : null,
        typeof body.backupProviderId === 'string' && body.backupProviderId.trim() ? body.backupProviderId.trim() : null,
        typeof body.backupUpstreamModelId === 'string' ? body.backupUpstreamModelId : null,
        body.providerScope,
        body.backupProviderScope,
      ),
    };
  });

  app.patch('/api/admin/ai/personal-model-bindings/:catalogModelId', async (request) => {
    const admin = requireAdmin(request);
    const { catalogModelId } = request.params as { catalogModelId: string };
    const body = bodyOf(request);
    const providerId = typeof body.providerId === 'string' && body.providerId.trim() ? body.providerId.trim() : null;
    return {
      bindings: commerce.setAdminAiModelBinding(
        admin.id,
        catalogModelId,
        providerId,
        typeof body.upstreamModelId === 'string' ? body.upstreamModelId : null,
        body.enabled !== false,
        typeof body.backupProviderId === 'string' && body.backupProviderId.trim() ? body.backupProviderId.trim() : null,
        typeof body.backupUpstreamModelId === 'string' ? body.backupUpstreamModelId : null,
        typeof body.requestProtocol === 'string' ? body.requestProtocol : null,
        body.providerScope,
        body.backupProviderScope,
      ),
    };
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
    if (typeof body.baseUrl === 'string' && body.baseUrl.trim()) {
      await assertSafeProviderUrl(body.baseUrl.trim());
    }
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
    if (typeof body.baseUrl === 'string' && body.baseUrl.trim()) {
      await assertSafeProviderUrl(body.baseUrl.trim());
    }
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
    await assertSafeProviderUrl(baseUrl);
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

  app.post('/api/admin/ai/providers/:id/models/sync', async (request) => {
    const admin = requireAdmin(request);
    const { id } = request.params as { id: string };
    const provider = commerce.aiProviderCredential(id);
    const baseUrl = provider.base_url.replace(/\/+$/, '');
    await assertSafeProviderUrl(baseUrl);
    const modelsUrl = /\/v1$/i.test(baseUrl) ? `${baseUrl}/models` : `${baseUrl}/v1/models`;
    const response = await fetch(modelsUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${decryptSecret(provider.encrypted_api_key!, config.encryptionSecret)}`,
      },
      signal: AbortSignal.timeout(Math.min(provider.timeout_ms, 30_000)),
    });
    const payload = await response.json().catch(() => undefined);
    if (!response.ok) throw new ApiError(`模型同步失败：上游返回 HTTP ${response.status}`, 502);
    const models = normalizeAdminModelList(payload);
    return { models: commerce.syncAiProviderCatalogModels(id, models, admin.id) };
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
    if (!payments) throw new ApiError('微信自动支付尚未配置。', 503);
    const { id } = request.params as { id: string };
    const body = bodyOf(request);
    try {
      return { refund: await payments.createRefund(id, admin.id, stringValue(body.reason, 'Reason', false)) };
    } catch (error) {
      if (error instanceof BusinessRuleError) throw error;
      const message = error instanceof Error ? error.message : '退款请求失败。';
      throw new ApiError(message, 502);
    }
  });

  app.post('/api/admin/refunds/:refundNo/sync', async (request) => {
    const admin = requireAdmin(request);
    if (!payments) throw new ApiError('微信自动支付尚未配置。', 503);
    const { refundNo } = request.params as { refundNo: string };
    return { refund: await payments.syncRefund(refundNo, admin.id) };
  });

  app.post('/api/admin/refunds/:refundNo/retry', async (request) => {
    const admin = requireAdmin(request);
    if (!payments) throw new ApiError('微信自动支付尚未配置。', 503);
    const { refundNo } = request.params as { refundNo: string };
    return { refund: await payments.retryRefund(refundNo, admin.id) };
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
    const order = repository.getOrder(id) as { checkout_channel?: string } | undefined;
    if (!order) throw new ApiError('订单不存在。', 404);
    if (order.checkout_channel === 'wechat-native') {
      if (!payments) throw new ApiError('微信支付状态暂时无法确认，不能直接取消自动支付订单。', 503);
      return payments.cancelOrder(id, { actorUserId: admin.id });
    }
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

  app.patch('/api/admin/products/:id', async (request) => {
    const admin = requireAdmin(request);
    const { id } = request.params as { id: string };
    const body = bodyOf(request);
    const allowedFields = new Set(['name', 'description', 'priceCents', 'grantedAiPoints', 'active']);
    const unsupportedField = Object.keys(body).find((field) => !allowedFields.has(field));
    if (unsupportedField) throw new ApiError(`不支持修改商品字段：${unsupportedField}。`);
    const patch: Record<string, string | number | boolean> = {};
    for (const field of ['name', 'description'] as const) {
      if (field in body) patch[field] = stringValue(body[field], field);
    }
    for (const field of [
      'priceCents',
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
