import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const { createVideoMediaUploader } = require('./video-media-upload.cjs') as {
  createVideoMediaUploader: (options: Record<string, unknown>) => {
    preparePayload: (payload: any, options?: { signal?: AbortSignal }) => Promise<any>;
    cleanup: (options: any) => Promise<{ removed: string[]; failed: unknown[] }>;
    statePath: string;
  };
};

const temporaryDirectories: string[] = [];
const servers: http.Server[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
  temporaryDirectories.splice(0).forEach((directory) => fs.rmSync(directory, { recursive: true, force: true }));
});

function temporaryAppDir() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-video-upload-'));
  temporaryDirectories.push(directory);
  return directory;
}

async function uploadServer() {
  const requests: Array<{ method?: string; url?: string; authorization?: string; body: Buffer }> = [];
  const server = http.createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    request.on('end', () => {
      requests.push({
        method: request.method,
        url: request.url,
        authorization: String(request.headers.authorization || ''),
        body: Buffer.concat(chunks),
      });
      response.writeHead(204);
      response.end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  servers.push(server);
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Upload test server did not bind a TCP port.');
  return { endpoint: `http://127.0.0.1:${address.port}`, requests };
}

function provider(endpoint: string, delivery: 'public-url' | 'presigned-url' = 'public-url') {
  return {
    id: 'seedance',
    protocol: 'ark-content-generation',
    mediaUpload: {
      mode: 's3-compatible',
      endpoint,
      bucket: 'video-bucket',
      region: 'cn-beijing',
      prefix: 'canvas-media',
      forcePathStyle: true,
      delivery,
      publicBaseUrl: delivery === 'public-url' ? 'https://cdn.example.com' : '',
      accessKey: 'upload-access',
      secretKey: 'upload-secret',
      cacheTtlHours: 1,
      urlExpiresSeconds: 3600,
    },
  };
}

describe('video media upload', () => {
  it('uploads local video once, reuses the hash cache, and never persists credentials', async () => {
    const server = await uploadServer();
    const uploader = createVideoMediaUploader({ appDir: temporaryAppDir() });
    const payload = {
      provider: provider(server.endpoint),
      request: {
        media: [{ kind: 'video', mimeType: 'video/mp4', url: 'data:video/mp4;base64,dmlkZW8=' }],
      },
    };

    const first = await uploader.preparePayload(payload);
    const second = await uploader.preparePayload(payload);

    expect(first.request.media[0].url).toMatch(/^https:\/\/cdn\.example\.com\/canvas-media\/[a-f0-9]{64}\.mp4$/);
    expect(second.request.media[0].url).toBe(first.request.media[0].url);
    expect(server.requests).toHaveLength(1);
    expect(server.requests[0].method).toBe('PUT');
    expect(server.requests[0].url).toMatch(/^\/video-bucket\/canvas-media\/[a-f0-9]{64}\.mp4$/);
    expect(server.requests[0].authorization).toContain('AWS4-HMAC-SHA256 Credential=upload-access/');
    expect(server.requests[0].body.toString('utf8')).toBe('video');
    const persisted = fs.readFileSync(uploader.statePath, 'utf8');
    expect(persisted).not.toContain('upload-access');
    expect(persisted).not.toContain('upload-secret');
  });

  it('creates private presigned delivery URLs and deletes expired cached objects', async () => {
    const server = await uploadServer();
    let timestamp = Date.parse('2026-07-20T00:00:00.000Z');
    const uploader = createVideoMediaUploader({ appDir: temporaryAppDir(), now: () => timestamp });
    const configuredProvider = provider(server.endpoint, 'presigned-url');
    const prepared = await uploader.preparePayload({
      provider: configuredProvider,
      request: {
        media: [{ kind: 'audio', mimeType: 'audio/mpeg', url: 'data:audio/mpeg;base64,YXVkaW8=' }],
      },
    });

    expect(prepared.request.media[0].url).toContain('X-Amz-Algorithm=AWS4-HMAC-SHA256');
    expect(prepared.request.media[0].url).toContain('X-Amz-Signature=');
    timestamp += 2 * 60 * 60 * 1000;
    const cleaned = await uploader.cleanup({ provider: configuredProvider, olderThanMs: 60 * 60 * 1000 });

    expect(cleaned.failed).toEqual([]);
    expect(cleaned.removed).toHaveLength(1);
    expect(server.requests.map((request) => request.method)).toEqual(['PUT', 'DELETE']);
  });

  it('uploads local Kling image, video, and audio inputs for URL-only workflows', async () => {
    const server = await uploadServer();
    const uploader = createVideoMediaUploader({ appDir: temporaryAppDir() });
    const configuredProvider = {
      ...provider(server.endpoint),
      id: 'kling',
      protocol: 'kling-official-video',
    };
    const prepared = await uploader.preparePayload({
      provider: configuredProvider,
      request: {
        media: [
          { kind: 'image', mimeType: 'image/png', url: 'data:image/png;base64,aW1hZ2U=' },
          { kind: 'video', mimeType: 'video/mp4', url: 'data:video/mp4;base64,dmlkZW8=' },
          { kind: 'audio', mimeType: 'audio/mpeg', url: 'data:audio/mpeg;base64,YXVkaW8=' },
        ],
      },
    });

    expect(prepared.request.media[0].url).toMatch(/^https:\/\/cdn\.example\.com\/canvas-media\/[a-f0-9]{64}\.png$/);
    expect(prepared.request.media[1].url).toMatch(/^https:\/\/cdn\.example\.com\/canvas-media\/[a-f0-9]{64}\.mp4$/);
    expect(prepared.request.media[2].url).toMatch(/^https:\/\/cdn\.example\.com\/canvas-media\/[a-f0-9]{64}\.mp3$/);
    expect(server.requests).toHaveLength(3);
    expect(server.requests.map((request) => request.body.toString('utf8'))).toEqual(['image', 'video', 'audio']);
  });

  it('explains how to recover when local provider media has no upload configuration', async () => {
    const uploader = createVideoMediaUploader({ appDir: temporaryAppDir() });

    await expect(uploader.preparePayload({
      provider: { id: 'kling', protocol: 'kling-official-video' },
      request: { media: [{ kind: 'video', url: 'data:video/mp4;base64,dmlkZW8=' }] },
    })).rejects.toThrow(/S3-compatible media upload configuration/);
  });
});
