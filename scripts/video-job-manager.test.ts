import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const { createVideoJobManager } = require('./video-job-manager.cjs') as {
  createVideoJobManager: (options: Record<string, unknown>) => {
    submit: (payload: Record<string, unknown>) => { id: string; status: string; attempt: number };
    get: (jobId: string, options?: { includeResult?: boolean }) => any;
    cancel: (jobId: string) => any;
    retry: (jobId: string, payload: Record<string, unknown>) => any;
    paths: { statePath: string };
  };
};

const temporaryDirectories: string[] = [];

afterEach(() => {
  temporaryDirectories.splice(0).forEach((directory) => {
    fs.rmSync(directory, { recursive: true, force: true });
  });
});

function temporaryAppDir() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-video-jobs-'));
  temporaryDirectories.push(directory);
  return directory;
}

async function waitForJob(manager: ReturnType<typeof createVideoJobManager>, jobId: string, statuses: string[]) {
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    const job = manager.get(jobId, { includeResult: true });
    if (job && statuses.includes(job.status)) return job;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`Video job ${jobId} did not reach ${statuses.join(', ')}.`);
}

describe('video job manager', () => {
  it('stages local media by hash, keeps credentials out of persistence, and materializes terminal results', async () => {
    let capturedPayload: any;
    const manager = createVideoJobManager({
      appDir: temporaryAppDir(),
      generateVideo: async (payload: unknown) => {
        capturedPayload = payload;
        return {
          ok: true,
          status: 'succeeded',
          taskId: 'provider-task-1',
          videos: [{
            name: 'result.mp4',
            mimeType: 'video/mp4',
            dataUrl: 'data:video/mp4;base64,cmVzdWx0',
          }],
          lastFrames: [{
            name: 'last-frame.png',
            mimeType: 'image/png',
            dataUrl: 'data:image/png;base64,dGFpbA==',
          }],
        };
      },
    });

    const submitted = manager.submit({
      projectId: 'project-a',
      nodeId: 'video-node-a',
      provider: { id: 'seedance', protocol: 'ark-content-generation', apiKey: 'top-secret-key' },
      request: {
        prompt: 'camera move',
        model: 'doubao-seedance-2-0-260128',
        media: [{ kind: 'video', mimeType: 'video/mp4', url: 'data:video/mp4;base64,aW5wdXQ=' }],
      },
    });
    const completed = await waitForJob(manager, submitted.id, ['succeeded']);

    expect(capturedPayload.request.media[0].url).toBe('data:video/mp4;base64,aW5wdXQ=');
    expect(completed.result.taskId).toBe('provider-task-1');
    expect(completed.result.videos[0].dataUrl).toBe('data:video/mp4;base64,cmVzdWx0');
    expect(completed.result.lastFrames[0].dataUrl).toBe('data:image/png;base64,dGFpbA==');
    const persisted = fs.readFileSync(manager.paths.statePath, 'utf8');
    expect(persisted).not.toContain('top-secret-key');
    expect(persisted).not.toContain('aW5wdXQ=');
    expect(persisted).not.toContain('cmVzdWx0');
    expect(persisted).not.toContain('dGFpbA==');
    expect(persisted).toContain('canvas-media:');
  });

  it('cancels an active local job through AbortSignal', async () => {
    const manager = createVideoJobManager({
      appDir: temporaryAppDir(),
      generateVideo: (_payload: unknown, options: { signal: AbortSignal }) => new Promise((_resolve, reject) => {
        options.signal.addEventListener('abort', () => {
          reject(Object.assign(new Error('cancelled'), { name: 'AbortError' }));
        }, { once: true });
      }),
    });
    const submitted = manager.submit({
      provider: { id: 'veo', protocol: 'google-genai-video', apiKey: 'key' },
      request: { prompt: 'test', model: 'veo-3.1-generate-preview', media: [] },
    });
    await waitForJob(manager, submitted.id, ['processing']);
    manager.cancel(submitted.id);
    const cancelled = await waitForJob(manager, submitted.id, ['cancelled']);

    expect(cancelled.error).toContain('cancelled');
    expect(cancelled.recoverable).toBe(true);
  });

  it('retries a failed job with fresh in-memory credentials', async () => {
    let attempts = 0;
    const manager = createVideoJobManager({
      appDir: temporaryAppDir(),
      generateVideo: async () => {
        attempts += 1;
        return attempts === 1
          ? { ok: false, status: 'failed', error: 'temporary failure' }
          : {
              ok: true,
              status: 'succeeded',
              videos: [{ mimeType: 'video/mp4', dataUrl: 'data:video/mp4;base64,b2s=' }],
            };
      },
    });
    const submitted = manager.submit({
      provider: { id: 'grok', protocol: 'grok-relay-video', apiKey: 'first-key' },
      request: { prompt: 'test', model: 'grok-imagine-video', media: [] },
    });
    await waitForJob(manager, submitted.id, ['failed']);
    const retried = manager.retry(submitted.id, {
      provider: { id: 'grok', protocol: 'grok-relay-video', apiKey: 'second-key' },
    });
    const completed = await waitForJob(manager, submitted.id, ['succeeded']);

    expect(retried.attempt).toBe(2);
    expect(completed.attempt).toBe(2);
    expect(attempts).toBe(2);
  });

});
