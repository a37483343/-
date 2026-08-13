import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { joinVideoUrl } = require('./video-url-utils.cjs') as {
  joinVideoUrl: (baseUrl: string, suffix: string) => string;
};
const {
  buildArkSeedanceVideoBody,
  buildGoogleClientOptions,
  buildGoogleVeoParameters,
  buildGrokRelayVideoBody,
  buildKlingAdvancedLipSyncBody,
  buildKlingRequest,
  buildSeedanceRelayVideoBody,
  buildXaiGrpcVideoRequest,
  collectKlingVideoUrls,
  createKlingAccessToken,
  generateKlingVideo,
  loadXaiVideoClientConstructor,
} = require('./video-adapters.cjs') as {
  buildArkSeedanceVideoBody: (provider: Record<string, unknown>, request: Record<string, unknown>) => Record<string, any>;
  buildGoogleClientOptions: (provider: Record<string, unknown>) => Record<string, unknown>;
  buildGoogleVeoParameters: (provider: Record<string, unknown>, request: Record<string, unknown>) => Record<string, any>;
  buildGrokRelayVideoBody: (provider: Record<string, unknown>, request: Record<string, unknown>) => Record<string, any>;
  buildKlingAdvancedLipSyncBody: (response: Record<string, unknown>, contract: Record<string, unknown>) => Record<string, any>;
  buildKlingRequest: (provider: Record<string, unknown>, request: Record<string, unknown>) => Record<string, any>;
  buildSeedanceRelayVideoBody: (provider: Record<string, unknown>, request: Record<string, unknown>) => Record<string, any>;
  buildXaiGrpcVideoRequest: (provider: Record<string, unknown>, request: Record<string, unknown>) => Record<string, any>;
  collectKlingVideoUrls: (value: unknown) => string[];
  createKlingAccessToken: (provider: Record<string, unknown>, nowSeconds: number) => string;
  generateKlingVideo: (
    provider: Record<string, unknown>,
    request: Record<string, unknown>,
    options?: Record<string, unknown>,
  ) => Promise<Record<string, any>>;
  loadXaiVideoClientConstructor: () => unknown;
};

describe('video adapters', () => {
  it('does not duplicate API version path segments', () => {
    expect(joinVideoUrl('https://apihost.cn/v1', '/v1/videos/generations')).toBe(
      'https://apihost.cn/v1/videos/generations',
    );
    expect(joinVideoUrl('https://example.com', '/v1/videos')).toBe('https://example.com/v1/videos');
  });

  it('loads the vendored xAI video service definition', () => {
    expect(typeof loadXaiVideoClientConstructor()).toBe('function');
  }, 30000);

  it('builds VEO first/last-frame parameters and Vertex client options', () => {
    const params = buildGoogleVeoParameters(
      { model: 'veo-3.1-generate-preview' },
      {
        prompt: 'camera pushes in',
        operation: 'first-last-frame',
        durationSeconds: 8,
        aspectRatio: '16:9',
        resolution: '1080p',
        media: [
          { kind: 'image', role: 'first_frame', url: 'data:image/png;base64,Zmlyc3Q=' },
          { kind: 'image', role: 'last_frame', url: 'data:image/png;base64,bGFzdA==' },
        ],
        options: {
          generateAudio: true,
          negativePrompt: 'blur',
          seed: 42,
          enhancePrompt: true,
          modelOptions: { person_generation: 'allow_adult' },
        },
      },
    );

    expect(params.model).toBe('veo-3.1-generate-preview');
    expect(params.prompt).toBe('camera pushes in');
    expect(params.image.imageBytes).toBe('Zmlyc3Q=');
    expect(params.config.lastFrame.imageBytes).toBe('bGFzdA==');
    expect(params.config).toMatchObject({
      durationSeconds: 8,
      aspectRatio: '16:9',
      resolution: '1080p',
      negativePrompt: 'blur',
      personGeneration: 'allow_adult',
    });
    expect(params.config).not.toHaveProperty('generateAudio');
    expect(params.config).not.toHaveProperty('enhancePrompt');
    expect(params.config).not.toHaveProperty('seed');
    expect(buildGoogleClientOptions({ authMode: 'vertex-ai', projectId: 'project-a', location: 'asia-east1' })).toEqual({
      vertexai: true,
      project: 'project-a',
      location: 'asia-east1',
    });
  });

  it('builds official Seedance 2.0 task fields without unverified camera controls', () => {
    const request = {
      prompt: 'a product rotates on a clean set',
      model: 'doubao-seedance-2-0-260128',
      durationSeconds: 8,
      aspectRatio: 'adaptive',
      resolution: '1080p',
      seed: 42,
      media: [
        { kind: 'image', role: 'first_frame', url: 'data:image/png;base64,Zmlyc3Q=' },
        { kind: 'audio', role: 'reference_audio', url: 'https://assets.example.com/reference.mp3' },
      ],
      options: {
        generateAudio: false,
        cameraFixed: true,
        enhancePrompt: true,
        webSearch: true,
        modelOptions: {
          auto_duration: true,
          return_last_frame: true,
          priority: 12,
          execution_expires_after: 300,
        },
      },
    };
    const ark = buildArkSeedanceVideoBody({ model: request.model }, request);
    const relay = buildSeedanceRelayVideoBody({ model: request.model }, request);

    expect(ark).toMatchObject({
      duration: -1,
      ratio: 'adaptive',
      resolution: '1080p',
      generate_audio: false,
      return_last_frame: true,
      priority: 9,
      execution_expires_after: 3600,
      tools: [{ type: 'web_search' }],
    });
    expect(ark).not.toHaveProperty('seed');
    expect(ark).not.toHaveProperty('camera_fixed');
    expect(ark).not.toHaveProperty('enhance_prompt');
    expect(relay).toMatchObject({
      duration: -1,
      generate_audio: false,
      return_last_frame: true,
      priority: 9,
      execution_expires_after: 3600,
    });
    expect(relay).not.toHaveProperty('seed');
    expect(relay).not.toHaveProperty('camera_fixed');
    expect(relay).not.toHaveProperty('enhance_prompt');
  });

  it('builds Kling API 2.0 payloads and keeps deterministic legacy JWT support', () => {
    const api2Contract = buildKlingRequest(
      { model: 'kling-o3', authMode: 'api-key' },
      {
        prompt: 'a calm tracking shot',
        operation: 'first-last-frame',
        durationSeconds: 12,
        aspectRatio: '9:16',
        resolution: '1080p',
        media: [
          { kind: 'image', role: 'first_frame', url: 'https://assets.example.com/first.png' },
          { kind: 'image', role: 'last_frame', url: 'https://assets.example.com/last.png' },
        ],
        options: { generateAudio: false, watermark: true, modelOptions: { multi_shot: true } },
      },
    );
    expect(api2Contract).toMatchObject({
      submitPath: '/image-to-video/kling-o3',
      queryPath: '/tasks',
      queryMode: 'task_ids',
      body: {
        contents: [
          { type: 'prompt', text: 'a calm tracking shot' },
          { type: 'first_frame', url: 'https://assets.example.com/first.png' },
          { type: 'last_frame', url: 'https://assets.example.com/last.png' },
        ],
        settings: {
          multi_shot: true,
          audio: 'off',
          resolution: '1080p',
          aspect_ratio: '9:16',
          duration: 12,
        },
        options: { watermark_info: { enabled: true } },
      },
    });
    expect(collectKlingVideoUrls({
      data: [{ outputs: [{ url: 'https://assets.example.com/kling-result.mp4' }] }],
    })).toEqual(['https://assets.example.com/kling-result.mp4']);

    const token = createKlingAccessToken({ apiKey: 'access', secretKey: 'secret' }, 1_700_000_000);
    const [, payload] = token.split('.');
    expect(JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))).toEqual({
      iss: 'access',
      exp: 1_700_001_800,
      nbf: 1_699_999_995,
    });

    const contract = buildKlingRequest(
      { model: 'kling-v2-1', authMode: 'kling-jwt' },
      {
        prompt: 'a calm tracking shot',
        operation: 'first-last-frame',
        durationSeconds: 10,
        aspectRatio: '9:16',
        qualityMode: 'pro',
        media: [
          { kind: 'image', role: 'first_frame', url: 'data:image/png;base64,Zmlyc3Q=' },
          { kind: 'image', role: 'last_frame', url: 'https://assets.example.com/last.png' },
        ],
        options: { negativePrompt: 'jitter' },
      },
    );

    expect(contract.submitPath).toBe('/v1/videos/image2video');
    expect(contract.body).toMatchObject({
      model_name: 'kling-v2-1',
      mode: 'pro',
      duration: '10',
      aspect_ratio: '9:16',
      image: 'Zmlyc3Q=',
      image_tail: 'https://assets.example.com/last.png',
      negative_prompt: 'jitter',
    });

    const extensionContract = buildKlingRequest(
      { model: 'kling-v2-1', authMode: 'kling-jwt' },
      {
        prompt: 'continue the shot',
        operation: 'video-extend',
        media: [{ kind: 'video', role: 'source_video', url: 'https://assets.example.com/source.mp4' }],
        options: { negativePrompt: 'jitter', modelOptions: { video_id: 'legacy-video-id' } },
      },
    );
    expect(extensionContract.body).not.toHaveProperty('negative_prompt');
    expect(extensionContract.body).not.toHaveProperty('video_url');
    expect(extensionContract.body.video_id).toBe('legacy-video-id');
  });

  it('builds the official Kling 3.0 Motion Control endpoint and payload', () => {
    const contract = buildKlingRequest(
      { model: 'kling-3.0', authMode: 'api-key' },
      {
        prompt: 'keep the facial identity stable',
        operation: 'motion-control',
        resolution: '1080p',
        media: [
          { kind: 'image', role: 'reference_image', url: 'https://assets.example.com/character.png' },
          { kind: 'video', role: 'source_video', url: 'https://assets.example.com/motion.mp4' },
        ],
        options: {
          generateAudio: true,
          watermark: false,
          modelOptions: { character_orientation: 'image' },
        },
      },
    );

    expect(contract).toMatchObject({
      submitPath: '/motion-control/kling-3.0',
      queryPath: '/tasks',
      queryMode: 'task_ids',
      body: {
        contents: [
          { type: 'prompt', text: 'keep the facial identity stable' },
          { type: 'image', url: 'https://assets.example.com/character.png' },
          { type: 'video', url: 'https://assets.example.com/motion.mp4' },
        ],
        settings: {
          character_orientation: 'image',
          resolution: '1080p',
          audio: 'original',
        },
        options: { watermark_info: { enabled: false } },
      },
    });
    expect(contract.body.settings).not.toHaveProperty('duration');
    expect(contract.body.settings).not.toHaveProperty('aspect_ratio');
    expect(contract.body.settings).not.toHaveProperty('multi_shot');
  });

  it('builds Kling Advanced Lip Sync from face recognition and clamps official volume limits', () => {
    const contract = buildKlingRequest(
      { model: 'kling-3.0', authMode: 'api-key' },
      {
        operation: 'lip-sync',
        media: [
          { kind: 'video', role: 'source_video', url: 'https://assets.example.com/person.mp4' },
          { kind: 'audio', role: 'source_audio', url: 'https://assets.example.com/voice.wav' },
        ],
        options: {
          watermark: true,
          modelOptions: {
            face_index: 0,
            sound_start_time: 0,
            sound_end_time: 3000,
            sound_insert_time: 1000,
            sound_volume: 5,
            original_audio_volume: -1,
          },
        },
      },
    );
    expect(contract).toMatchObject({
      workflow: 'advanced-lip-sync',
      identifyPath: '/v1/videos/identify-face',
      identifyBody: { video_url: 'https://assets.example.com/person.mp4' },
      submitPath: '/v1/videos/advanced-lip-sync',
      queryPath: '/v1/videos/advanced-lip-sync',
      faceIndex: 0,
      soundFile: 'https://assets.example.com/voice.wav',
    });

    const body = buildKlingAdvancedLipSyncBody({
      data: {
        session_id: 'session-1',
        face_data: [{ face_id: 'face-1', start_time: 0, end_time: 5200 }],
      },
    }, contract);
    expect(body).toEqual({
      session_id: 'session-1',
      face_choose: [{
        face_id: 'face-1',
        sound_file: 'https://assets.example.com/voice.wav',
        sound_insert_time: 1000,
        sound_start_time: 0,
        sound_end_time: 3000,
        sound_volume: 2,
        original_audio_volume: 0,
      }],
      watermark_info: { enabled: true },
    });
    expect(() => buildKlingAdvancedLipSyncBody({
      data: {
        session_id: 'session-1',
        face_data: [{ face_id: 'face-1', start_time: 0, end_time: 5200 }],
      },
    }, { ...contract, soundStartTime: 1000, soundEndTime: 2500 })).toThrow(
      'Kling lip-sync audio crop must be at least 2 seconds.',
    );
  });

  it('automatically runs identify-face before Advanced Lip Sync and polls its dedicated task path', async () => {
    const requests: Array<{ url: string; method: string; body?: string }> = [];
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      requests.push({ url, method, body: typeof init?.body === 'string' ? init.body : undefined });
      if (url.endsWith('/v1/videos/identify-face')) {
        return new Response(JSON.stringify({
          code: 0,
          data: {
            session_id: 'session-2',
            face_data: [{ face_id: 'face-first', start_time: 0, end_time: 6000 }],
          },
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.endsWith('/v1/videos/advanced-lip-sync') && method === 'POST') {
        return new Response(JSON.stringify({
          code: 0,
          data: { task_id: 'lip-task-1', task_status: 'submitted' },
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.endsWith('/v1/videos/advanced-lip-sync/lip-task-1')) {
        return new Response(JSON.stringify({
          code: 0,
          data: {
            task_id: 'lip-task-1',
            task_status: 'succeed',
            task_result: { videos: [{ url: 'https://assets.example.com/lip-result.mp4' }] },
          },
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url === 'https://assets.example.com/lip-result.mp4') {
        return new Response(new Uint8Array([0, 1, 2, 3]), {
          status: 200,
          headers: { 'Content-Type': 'video/mp4' },
        });
      }
      return new Response('not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const result = await generateKlingVideo(
        {
          model: 'kling-3.0',
          authMode: 'api-key',
          apiKey: 'test-only-key',
          baseUrl: 'https://api-singapore.klingai.com',
        },
        {
          operation: 'lip-sync',
          media: [
            { kind: 'video', role: 'source_video', url: 'https://assets.example.com/person.mp4' },
            { kind: 'audio', role: 'source_audio', url: 'https://assets.example.com/voice.wav' },
          ],
          options: { modelOptions: {} },
        },
        { pollIntervalMs: 1, timeoutMs: 1000 },
      );

      expect(result.ok).toBe(true);
      expect(result.taskId).toBe('lip-task-1');
      expect(result.videos).toHaveLength(1);
      expect(requests.map((item) => `${item.method} ${item.url}`)).toEqual([
        'POST https://api-singapore.klingai.com/v1/videos/identify-face',
        'POST https://api-singapore.klingai.com/v1/videos/advanced-lip-sync',
        'GET https://api-singapore.klingai.com/v1/videos/advanced-lip-sync/lip-task-1',
        'GET https://assets.example.com/lip-result.mp4',
      ]);
      expect(JSON.parse(requests[1].body || '{}')).toMatchObject({
        session_id: 'session-2',
        face_choose: [{ face_id: 'face-first' }],
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('builds the dedicated Grok relay contract without Seedance fields', () => {
    const body = buildGrokRelayVideoBody(
      { model: 'grok-imagine-video-1.5' },
      {
        prompt: 'a red kite above the sea',
        model: 'grok-imagine-video-1.5',
        operation: 'reference-to-video',
        durationSeconds: 15,
        aspectRatio: '3:2',
        resolution: '720p',
        media: [
          { kind: 'image', role: 'reference_image', url: 'data:image/png;base64,aW1hZ2U=' },
        ],
        options: { modelOptions: { preset_voice_ids: ['eve'] } },
      },
    );

    expect(body).toMatchObject({
      model: 'grok-imagine-video-1.5',
      duration: 15,
      aspect_ratio: '3:2',
      resolution: '720p',
      reference_images: [{ url: 'data:image/png;base64,aW1hZ2U=' }],
      reference_audios: [{ voice_id: 'eve' }],
    });
    expect(body).not.toHaveProperty('size');
    expect(body).not.toHaveProperty('image_urls');
    expect(body).not.toHaveProperty('seed');
    expect(body).not.toHaveProperty('enhance_prompt');
  });

  it('maps official Grok operations to the xAI gRPC schema', () => {
    const generation = buildXaiGrpcVideoRequest(
      { model: 'grok-imagine-video' },
      {
        prompt: 'change the sky to sunset',
        operation: 'video-edit',
        durationSeconds: 12,
        aspectRatio: '2:3',
        resolution: '720p',
        media: [{ kind: 'video', role: 'source_video', url: 'data:video/mp4;base64,dmlkZW8=' }],
      },
    );
    expect(generation).toEqual({
      method: 'GenerateVideo',
      request: expect.objectContaining({
        model: 'grok-imagine-video',
        duration: 12,
        aspectRatio: 'VIDEO_ASPECT_RATIO_2_3',
        resolution: 'VIDEO_RESOLUTION_720P',
        video: { url: 'data:video/mp4;base64,dmlkZW8=' },
      }),
    });

    const extension = buildXaiGrpcVideoRequest(
      { model: 'grok-imagine-video' },
      {
        prompt: 'continue the camera movement',
        operation: 'video-extend',
        durationSeconds: 15,
        media: [{ kind: 'video', role: 'source_video', url: 'https://assets.example.com/source.mp4' }],
      },
    );
    expect(extension).toEqual({
      method: 'ExtendVideo',
      request: {
        prompt: 'continue the camera movement',
        model: 'grok-imagine-video',
        video: { url: 'https://assets.example.com/source.mp4' },
        duration: 10,
      },
    });
  });
});
