import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const {
  buildMiniMaxH3Content,
  buildMiniMaxH3ContextIRBody,
  buildMiniMaxH3GenerationBody,
  buildMiniMaxH3RegenerationBody,
} = require('./minimax-h3.cjs') as Record<string, (...args: any[]) => any>;
const {
  buildGoogleOmniInteractionParams,
  omniFileNameFromUri,
  outputVideoFromInteraction,
} = require('./google-omni.cjs') as Record<string, (...args: any[]) => any>;
const {
  buildNodeArgs: buildRunningHubNodeArgs,
  buildRunArgs: buildRunningHubRunArgs,
} = require('./runninghub.cjs') as Record<string, (...args: any[]) => any>;

describe('RunningHub H3 AI App adapter', () => {
  it('maps prompt and first/last frame inputs to rh app run arguments', () => {
    expect(buildRunningHubNodeArgs(
      { runningHubApps: { promptNode: '52:prompt', firstFrameNode: '39:image', lastFrameNode: '40:image' } },
      { prompt: 'camera pushes forward', operation: 'first-last-frame' },
      [
        { kind: 'image', role: 'first_frame', filePath: 'first.png' },
        { kind: 'image', role: 'last_frame', filePath: 'last.png' },
      ],
    )).toEqual([
      '--node', '52:prompt=camera pushes forward',
      '--file', '39:image=first.png',
      '--file', '40:image=last.png',
    ]);
  });

  it('maps multiple references to comma-separated RunningHub node fields', () => {
    const args = buildRunningHubNodeArgs(
      {
        runningHubApps: {
          promptNode: '52:prompt',
          referenceImageNode: '39:image,40:image',
          referenceVideoNode: '41:video',
          referenceAudioNode: '42:audio',
        },
      },
      { prompt: 'multi reference shot', operation: 'reference-to-video' },
      [
        { kind: 'image', filePath: 'reference-1.png' },
        { kind: 'image', filePath: 'reference-2.png' },
        { kind: 'video', filePath: 'reference.mp4' },
        { kind: 'audio', filePath: 'reference.mp3' },
      ],
    );

    expect(args).toContain('39:image=reference-1.png');
    expect(args).toContain('40:image=reference-2.png');
    expect(args).toContain('41:video=reference.mp4');
    expect(args).toContain('42:audio=reference.mp3');
  });

  it('passes the selected RunningHub instance type to the final CLI command', () => {
    expect(buildRunningHubRunArgs(
      { runningHubApps: { promptNode: '52:prompt', instanceType: 'plus' } },
      { prompt: 'hero shot' },
      [],
      '1234567890',
      'C:\\temp\\output',
    )).toEqual([
      '--json', 'app', 'run', '1234567890',
      '--node', '52:prompt=hero shot',
      '--instance-type', 'plus',
      '--output', 'C:\\temp\\output',
    ]);
  });
});

describe('MiniMax H3 video adapter', () => {
  it('builds official multimodal content and generation fields', () => {
    const request = {
      model: 'MiniMax-H3',
      prompt: 'track toward the subject',
      operation: 'reference-to-video',
      durationSeconds: 20,
      aspectRatio: '21:9',
      resolution: '2k',
      media: [
        { kind: 'image', role: 'reference_image', url: 'https://assets.example.com/look.png' },
        { kind: 'video', role: 'reference_video', url: 'https://assets.example.com/motion.mp4' },
        { kind: 'audio', role: 'reference_audio', url: 'https://assets.example.com/score.mp3' },
      ],
    };

    expect(buildMiniMaxH3Content(request)).toEqual([
      { type: 'text', text: 'track toward the subject' },
      { type: 'image_url', image_url: { url: 'https://assets.example.com/look.png' }, role: 'reference_image' },
      { type: 'video_url', video_url: { url: 'https://assets.example.com/motion.mp4' }, role: 'reference_video' },
      { type: 'audio_url', audio_url: { url: 'https://assets.example.com/score.mp3' }, role: 'reference_audio' },
    ]);
    expect(buildMiniMaxH3GenerationBody({}, request)).toMatchObject({
      model: 'MiniMax-H3',
      resolution: '2K',
      duration: 15,
      ratio: '21:9',
    });
    expect(buildMiniMaxH3ContextIRBody({}, request)).not.toHaveProperty('resolution');
  });

  it('builds same-task 2K regeneration and rejects missing source task IDs', () => {
    const request = {
      model: 'MiniMax-H3',
      operation: 'video-upscale',
      media: [{ kind: 'video', url: 'https://assets.example.com/source.mp4', sourceTaskId: 'task-768p' }],
      options: { watermark: true },
    };

    expect(buildMiniMaxH3RegenerationBody({}, request)).toEqual({
      model: 'MiniMax-H3',
      source_task_id: 'task-768p',
      resolution: '2K',
      aigc_watermark: true,
    });
    expect(() => buildMiniMaxH3RegenerationBody({}, { ...request, media: [] })).toThrow(
      'MiniMax H3 2K regeneration requires the source H3 task ID.',
    );
  });
});

describe('Google Gemini Omni video adapter', () => {
  it('builds reference-to-video Interactions API params with URI delivery', () => {
    const params = buildGoogleOmniInteractionParams(
      { id: 'google-omni', model: 'gemini-omni-flash-preview' },
      {
        prompt: 'keep the product identity',
        operation: 'reference-to-video',
        media: [
          { kind: 'image', url: 'data:image/png;base64,aW1hZ2U=', mimeType: 'image/png' },
          { kind: 'image', url: 'https://assets.example.com/look.png', mimeType: 'image/png' },
        ],
      },
    );

    expect(params).toMatchObject({
      model: 'gemini-omni-flash-preview',
      response_format: { type: 'video', delivery: 'uri', aspect_ratio: '16:9' },
      generation_config: { video_config: { task: 'reference_to_video' } },
      background: true,
      store: true,
    });
    expect(params.input).toEqual([
      { type: 'image', data: 'aW1hZ2U=', mime_type: 'image/png' },
      { type: 'image', uri: 'https://assets.example.com/look.png', mime_type: 'image/png' },
      { type: 'text', text: 'keep the product identity' },
    ]);
  });

  it('reuses a same-provider interaction for stateful edits and rejects audio', () => {
    const params = buildGoogleOmniInteractionParams(
      { id: 'google-omni', model: 'gemini-omni-flash-preview' },
      {
        prompt: 'change the sky to sunset',
        operation: 'video-edit',
        media: [{
          kind: 'video',
          url: 'data:video/mp4;base64,dmlkZW8=',
          sourceProviderId: 'google-omni',
          sourceInteractionId: 'interaction-previous',
        }],
      },
    );

    expect(params.previous_interaction_id).toBe('interaction-previous');
    expect(params.input).toBe('change the sky to sunset');
    expect(params.generation_config.video_config.task).toBe('edit');
    expect(() => buildGoogleOmniInteractionParams(
      { id: 'google-omni' },
      { prompt: 'use this sound', media: [{ kind: 'audio', url: 'data:audio/wav;base64,YQ==' }] },
    )).toThrow('Gemini Omni Flash does not support audio reference uploads.');
  });

  it('maps uploaded video URIs to document inputs and extracts file names for polling', () => {
    const params = buildGoogleOmniInteractionParams(
      { id: 'google-omni', model: 'gemini-omni-flash-preview' },
      {
        prompt: 'make the mirror ripple',
        operation: 'video-edit',
        aspectRatio: '9:16',
        media: [{ kind: 'video', url: 'https://generativelanguage.googleapis.com/v1beta/files/video-123' }],
      },
    );

    expect(params.input[0]).toEqual({
      type: 'document',
      uri: 'https://generativelanguage.googleapis.com/v1beta/files/video-123',
    });
    expect(params.response_format.aspect_ratio).toBe('9:16');
    expect(omniFileNameFromUri('https://generativelanguage.googleapis.com/v1beta/files/video-123:download?alt=media')).toBe(
      'files/video-123',
    );
  });

  it('extracts completed video content from interaction steps', () => {
    expect(outputVideoFromInteraction({
      steps: [{ content: [{ type: 'text', text: 'done' }, { type: 'video', data: 'dmlkZW8=' }] }],
    })).toEqual({ type: 'video', data: 'dmlkZW8=' });
  });
});
