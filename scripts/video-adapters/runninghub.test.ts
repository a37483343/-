import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const {
  buildNodeArgs,
  inferRunningHubNodeMapping,
  runningHubH3Candidates,
  runningHubApiHost,
} = require('./runninghub.cjs') as {
  buildNodeArgs: (
    provider: Record<string, any>,
    request: Record<string, any>,
    files: Array<Record<string, any>>,
  ) => string[];
  inferRunningHubNodeMapping: (
    nodes: Array<Record<string, unknown>>,
    mode: 'text-to-video' | 'first-last-frame' | 'omni-reference',
  ) => { mapping: Record<string, string>; warnings: string[] };
  runningHubH3Candidates: (apps: Array<Record<string, unknown>>) => Array<{ webappId: string; modeHint: string }>;
  runningHubApiHost: (provider: Record<string, unknown>) => string;
};

describe('RunningHub workflow installer', () => {
  it('routes domestic and international accounts to their matching API hosts', () => {
    expect(runningHubApiHost({ runningHubSite: 'cn' })).toBe('https://www.runninghub.cn');
    expect(runningHubApiHost({ runningHubSite: 'ai' })).toBe('https://www.runninghub.ai');
    expect(runningHubApiHost({})).toBe('https://www.runninghub.cn');
  });

  it('infers prompt and first/last image nodes from app info', () => {
    const result = inferRunningHubNodeMapping([
      { nodeId: '52', fieldName: 'prompt', fieldType: 'STRING', fieldValue: '' },
      { nodeId: '39', fieldName: 'first_image', fieldType: 'IMAGE', fieldValue: '' },
      { nodeId: '40', fieldName: 'last_image', fieldType: 'IMAGE', fieldValue: '' },
      { nodeId: '61', fieldName: 'duration', fieldType: 'INT', fieldValue: 6 },
    ], 'first-last-frame');

    expect(result.mapping).toMatchObject({
      promptNode: '52:prompt',
      firstFrameNode: '39:first_image',
      lastFrameNode: '40:last_image',
      durationNode: '61:duration',
    });
    expect(result.warnings).toEqual([]);
  });

  it('infers multi-reference media nodes', () => {
    const result = inferRunningHubNodeMapping([
      { nodeId: 10, fieldName: 'positive_prompt', fieldType: 'STRING' },
      { nodeId: 11, fieldName: 'reference_image_1', fieldType: 'IMAGE' },
      { nodeId: 12, fieldName: 'reference_image_2', fieldType: 'IMAGE' },
      { nodeId: 13, fieldName: 'reference_video', fieldType: 'VIDEO' },
      { nodeId: 14, fieldName: 'reference_audio', fieldType: 'AUDIO' },
    ], 'omni-reference');

    expect(result.mapping).toMatchObject({
      promptNode: '10:positive_prompt',
      referenceImageNode: '11:reference_image_1,12:reference_image_2',
      referenceVideoNode: '13:reference_video',
      referenceAudioNode: '14:reference_audio',
    });
  });

  it('uses mode-specific node mappings when building CLI arguments', () => {
    const args = buildNodeArgs({
      runningHubApps: {
        promptNode: '1:legacy_prompt',
        textToVideoMapping: { promptNode: '52:prompt', durationNode: '61:duration' },
      },
    }, {
      operation: 'text-to-video',
      prompt: 'camera pushes in',
      durationSeconds: 8,
    }, []);

    expect(args).toEqual([
      '--node', '52:prompt=camera pushes in',
      '--node', '61:duration=8',
    ]);
  });

  it('selects exact text, first-last, and multi-reference apps from the official H3 list', () => {
    const apps = runningHubH3Candidates([
      { webappId: '1', title: 'MiniMax H3 FL2VA开源版-文生视频' },
      { webappId: '2', title: 'MiniMax H3 FL2VA开源版-首帧参考生视频' },
      { webappId: '3', title: 'MiniMax H3 FL2VA开源版-尾帧参考生视频' },
      { webappId: '4', title: 'MiniMax H3 FL2VA开源版-首尾帧参考生视频' },
      { webappId: '5', title: '加速版-MiniMax H3｜多参图像音频生视频' },
      { webappId: '6', title: 'MiniMax-H3 动作迁移' },
    ]);

    expect(apps).toEqual([
      expect.objectContaining({ webappId: '1', modeHint: 'text-to-video' }),
      expect.objectContaining({ webappId: '4', modeHint: 'first-last-frame' }),
      expect.objectContaining({ webappId: '5', modeHint: 'omni-reference' }),
    ]);
  });
});
