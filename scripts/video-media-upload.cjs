const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_URL_EXPIRES_SECONDS = 24 * 60 * 60;

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function hmac(key, value, encoding) {
  return crypto.createHmac('sha256', key).update(value).digest(encoding);
}

function parseDataUrl(value) {
  const match = String(value || '').match(/^data:([^;,]+);base64,(.+)$/s);
  if (!match) return undefined;
  return { mimeType: match[1].trim().toLowerCase(), buffer: Buffer.from(match[2], 'base64') };
}

function extensionForMimeType(mimeType) {
  const known = {
    'video/mp4': '.mp4',
    'video/webm': '.webm',
    'video/quicktime': '.mov',
    'audio/mpeg': '.mp3',
    'audio/mp4': '.m4a',
    'audio/wav': '.wav',
    'audio/x-wav': '.wav',
    'audio/ogg': '.ogg',
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/webp': '.webp',
    'image/gif': '.gif',
  };
  return known[String(mimeType || '').toLowerCase()] || '.bin';
}

function awsEncode(value) {
  return encodeURIComponent(String(value || '')).replace(/[!'()*]/g, (character) => (
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  ));
}

function encodeObjectKey(key) {
  return String(key || '').split('/').filter(Boolean).map(awsEncode).join('/');
}

function normalizedEndpoint(endpoint) {
  const clean = String(endpoint || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(clean)) throw new Error('S3-compatible upload endpoint must start with http:// or https://.');
  return new URL(clean);
}

function normalizedPrefix(prefix) {
  return String(prefix || 'ai-canvas-video').trim().replace(/^\/+|\/+$/g, '') || 'ai-canvas-video';
}

function normalizedUploadConfig(provider) {
  const config = provider?.mediaUpload || {};
  if (config.mode !== 's3-compatible') return { mode: 'none' };
  const endpoint = normalizedEndpoint(config.endpoint);
  const bucket = String(config.bucket || '').trim();
  const region = String(config.region || '').trim() || 'us-east-1';
  const accessKey = String(config.accessKey || '').trim();
  const secretKey = String(config.secretKey || '').trim();
  if (!bucket) throw new Error('Media upload bucket is required for local media inputs.');
  if (!accessKey) throw new Error('Media upload Access Key is required for local media inputs.');
  if (!secretKey) throw new Error('Media upload Secret Key is required for local media inputs.');
  const delivery = config.delivery === 'public-url' ? 'public-url' : 'presigned-url';
  const publicBaseUrl = String(config.publicBaseUrl || '').trim().replace(/\/+$/, '');
  if (delivery === 'public-url' && !publicBaseUrl) {
    throw new Error('A public media base URL is required when upload delivery uses public URLs.');
  }
  return {
    mode: 's3-compatible',
    endpoint,
    bucket,
    region,
    accessKey,
    secretKey,
    sessionToken: String(config.sessionToken || '').trim(),
    prefix: normalizedPrefix(config.prefix),
    forcePathStyle: config.forcePathStyle !== false,
    delivery,
    publicBaseUrl,
    urlExpiresSeconds: Math.max(60, Math.min(604800, Number(config.urlExpiresSeconds) || DEFAULT_URL_EXPIRES_SECONDS)),
    cacheTtlMs: Math.max(60 * 60 * 1000, (Number(config.cacheTtlHours) || 168) * 60 * 60 * 1000),
  };
}

function objectRequestTarget(config, objectKey) {
  const endpoint = new URL(config.endpoint.toString());
  const encodedKey = encodeObjectKey(objectKey);
  if (config.forcePathStyle) {
    endpoint.pathname = `${endpoint.pathname.replace(/\/+$/, '')}/${awsEncode(config.bucket)}/${encodedKey}`.replace(/\/+/g, '/');
  } else {
    endpoint.hostname = `${config.bucket}.${endpoint.hostname}`;
    endpoint.pathname = `${endpoint.pathname.replace(/\/+$/, '')}/${encodedKey}`.replace(/\/+/g, '/');
  }
  return endpoint;
}

function amzDate(timestamp) {
  return new Date(timestamp).toISOString().replace(/[:-]|\.\d{3}/g, '');
}

function signingKey(secretKey, dateStamp, region) {
  const dateKey = hmac(`AWS4${secretKey}`, dateStamp);
  const regionKey = hmac(dateKey, region);
  const serviceKey = hmac(regionKey, 's3');
  return hmac(serviceKey, 'aws4_request');
}

function canonicalQuery(parameters) {
  return Object.entries(parameters)
    .filter(([, value]) => value !== undefined && value !== '')
    .map(([key, value]) => [awsEncode(key), awsEncode(value)])
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join('&');
}

function signedRequest({ config, method, objectKey, payloadHash, mimeType, timestamp }) {
  const url = objectRequestTarget(config, objectKey);
  const dateTime = amzDate(timestamp);
  const dateStamp = dateTime.slice(0, 8);
  const headers = {
    'content-type': mimeType || 'application/octet-stream',
    host: url.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': dateTime,
    ...(config.sessionToken ? { 'x-amz-security-token': config.sessionToken } : {}),
  };
  const headerNames = Object.keys(headers).sort();
  const canonicalHeaders = headerNames.map((name) => `${name}:${String(headers[name]).trim()}\n`).join('');
  const signedHeaders = headerNames.join(';');
  const canonicalRequest = [
    method,
    url.pathname || '/',
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');
  const scope = `${dateStamp}/${config.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    dateTime,
    scope,
    sha256(canonicalRequest),
  ].join('\n');
  const signature = hmac(signingKey(config.secretKey, dateStamp, config.region), stringToSign, 'hex');
  return {
    url,
    headers: {
      'Content-Type': headers['content-type'],
      Host: headers.host,
      'X-Amz-Content-Sha256': headers['x-amz-content-sha256'],
      'X-Amz-Date': headers['x-amz-date'],
      ...(config.sessionToken ? { 'X-Amz-Security-Token': config.sessionToken } : {}),
      Authorization: `AWS4-HMAC-SHA256 Credential=${config.accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
  };
}

function presignedGetUrl(config, objectKey, timestamp) {
  const url = objectRequestTarget(config, objectKey);
  const dateTime = amzDate(timestamp);
  const dateStamp = dateTime.slice(0, 8);
  const scope = `${dateStamp}/${config.region}/s3/aws4_request`;
  const parameters = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${config.accessKey}/${scope}`,
    'X-Amz-Date': dateTime,
    'X-Amz-Expires': String(config.urlExpiresSeconds),
    'X-Amz-SignedHeaders': 'host',
    ...(config.sessionToken ? { 'X-Amz-Security-Token': config.sessionToken } : {}),
  };
  const query = canonicalQuery(parameters);
  const canonicalRequest = [
    'GET',
    url.pathname || '/',
    query,
    `host:${url.host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    dateTime,
    scope,
    sha256(canonicalRequest),
  ].join('\n');
  const signature = hmac(signingKey(config.secretKey, dateStamp, config.region), stringToSign, 'hex');
  url.search = `${query}&X-Amz-Signature=${signature}`;
  return url.toString();
}

function publicObjectUrl(config, objectKey) {
  return `${config.publicBaseUrl}/${encodeObjectKey(objectKey)}`;
}

function storageFingerprint(config) {
  return sha256(JSON.stringify({
    endpoint: config.endpoint.toString(),
    bucket: config.bucket,
    region: config.region,
    prefix: config.prefix,
    forcePathStyle: config.forcePathStyle,
  })).slice(0, 24);
}

function atomicWriteJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.${process.pid}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(temporaryPath, JSON.stringify(value, null, 2), 'utf8');
  fs.renameSync(temporaryPath, filePath);
}

function createVideoMediaUploader({ appDir, fetchImpl = fetch, now = () => Date.now() } = {}) {
  if (!appDir) throw new Error('Video media uploader appDir is required.');
  const statePath = path.join(path.resolve(appDir), 'video-jobs', 'upload-cache.json');
  let records = [];
  try {
    const parsed = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, 'utf8')) : {};
    records = Array.isArray(parsed.records) ? parsed.records : [];
  } catch {
    records = [];
  }

  function persist() {
    atomicWriteJson(statePath, { version: 1, records });
  }

  function deliveryUrl(config, objectKey) {
    return config.delivery === 'public-url'
      ? publicObjectUrl(config, objectKey)
      : presignedGetUrl(config, objectKey, now());
  }

  async function uploadDataUrl(config, parsed, signal) {
    const digest = sha256(parsed.buffer);
    const objectKey = `${config.prefix}/${digest}${extensionForMimeType(parsed.mimeType)}`;
    const fingerprint = storageFingerprint(config);
    const recordKey = `${fingerprint}:${digest}`;
    let record = records.find((candidate) => candidate.key === recordKey);
    const timestamp = now();
    if (!record || Number(record.expiresAt || 0) <= timestamp) {
      const request = signedRequest({
        config,
        method: 'PUT',
        objectKey,
        payloadHash: digest,
        mimeType: parsed.mimeType,
        timestamp,
      });
      const response = await fetchImpl(request.url, {
        method: 'PUT',
        headers: request.headers,
        body: parsed.buffer,
        signal,
      });
      if (!response.ok) {
        const body = await response.text().catch(() => '');
        throw new Error(`Media upload failed (${response.status}): ${body.slice(0, 500)}`);
      }
      record = {
        key: recordKey,
        storageFingerprint: fingerprint,
        objectKey,
        mimeType: parsed.mimeType,
        sizeBytes: parsed.buffer.length,
        createdAt: timestamp,
        lastUsedAt: timestamp,
        expiresAt: timestamp + config.cacheTtlMs,
      };
      records = records.filter((candidate) => candidate.key !== recordKey);
      records.push(record);
    } else {
      record.lastUsedAt = timestamp;
    }
    persist();
    return deliveryUrl(config, objectKey);
  }

  async function preparePayload(payload, { signal } = {}) {
    const provider = payload?.provider || {};
    const request = payload?.request || {};
    const media = Array.isArray(request.media) ? request.media : [];
    const protocol = String(provider.protocol || '');
    const localTransferMedia = media.filter((item) => (
      (
        item?.kind === 'video' ||
        item?.kind === 'audio' ||
        (protocol === 'kling-official-video' && item?.kind === 'image')
      ) && parseDataUrl(item?.url)
    ));
    if (!localTransferMedia.length) return payload;
    if (protocol !== 'ark-content-generation' && protocol !== 'seedance-relay' && protocol !== 'kling-official-video') {
      return payload;
    }
    const config = normalizedUploadConfig(provider);
    if (config.mode !== 's3-compatible') {
      throw new Error('Local media input requires S3-compatible media upload configuration for this provider. Configure it in API Settings, or use a public HTTP(S) URL.');
    }
    const preparedMedia = [];
    for (const item of media) {
      const parsed = (
        item?.kind === 'video' ||
        item?.kind === 'audio' ||
        (protocol === 'kling-official-video' && item?.kind === 'image')
      ) ? parseDataUrl(item?.url) : undefined;
      if (!parsed) {
        preparedMedia.push(item);
        continue;
      }
      preparedMedia.push({
        ...item,
        url: await uploadDataUrl(config, parsed, signal),
        mimeType: item.mimeType || parsed.mimeType,
      });
    }
    return {
      ...payload,
      request: { ...request, media: preparedMedia },
    };
  }

  async function cleanup({ provider, olderThanMs = DEFAULT_CACHE_TTL_MS, signal } = {}) {
    const config = normalizedUploadConfig(provider);
    if (config.mode !== 's3-compatible') throw new Error('S3-compatible media upload configuration is required for cleanup.');
    const fingerprint = storageFingerprint(config);
    const cutoff = now() - Math.max(0, Number(olderThanMs) || DEFAULT_CACHE_TTL_MS);
    const removed = [];
    const failed = [];
    for (const record of records.filter((candidate) => (
      candidate.storageFingerprint === fingerprint && Number(candidate.lastUsedAt || candidate.createdAt || 0) <= cutoff
    ))) {
      const request = signedRequest({
        config,
        method: 'DELETE',
        objectKey: record.objectKey,
        payloadHash: sha256(Buffer.alloc(0)),
        mimeType: 'application/octet-stream',
        timestamp: now(),
      });
      try {
        const response = await fetchImpl(request.url, { method: 'DELETE', headers: request.headers, signal });
        if (!response.ok && response.status !== 404) throw new Error(`HTTP ${response.status}`);
        removed.push(record.key);
      } catch (error) {
        failed.push({ key: record.key, error: error instanceof Error ? error.message : String(error) });
      }
    }
    if (removed.length) {
      const removedSet = new Set(removed);
      records = records.filter((record) => !removedSet.has(record.key));
      persist();
    }
    return { removed, failed };
  }

  return { preparePayload, cleanup, statePath };
}

module.exports = {
  createVideoMediaUploader,
  normalizedUploadConfig,
  objectRequestTarget,
  presignedGetUrl,
  signedRequest,
};
