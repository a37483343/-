import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createDefaultVideoGenerationConfig } from '../../../../../store/workflow/workflowDefaults';
import { defaultVideoProviders } from '../../../../../store/workflow/workflowVideoProviders';
import type { CanvasNodeData } from '../../../../../types';
import { videoPreviewNodeView } from './VideoNodeViews';
import { VideoNodeInspector } from './VideoNodeInspector';

function videoNode(): CanvasNodeData {
  return {
    id: 'video-node-1',
    type: 'video',
    title: '主镜头',
    prompt: '一艘银色飞船穿过晨雾，镜头缓慢推进。',
    position: { x: 120, y: 180 },
    size: { width: 520, height: 360 },
    status: 'idle',
    createdAt: '2026-07-21T00:00:00.000Z',
    updatedAt: '2026-07-21T00:00:00.000Z',
    generationConfig: createDefaultVideoGenerationConfig('volcengine-seedance'),
  };
}

describe('VideoNodeInspector', () => {
  it('renders the four supported model families, provider state and connected-input summary', () => {
    const providers = defaultVideoProviders.map((provider) => (
      provider.id === 'volcengine-seedance'
        ? { ...provider, status: 'success' as const }
        : provider
    ));
    const markup = renderToStaticMarkup(createElement(VideoNodeInspector, {
      node: videoNode(),
      videoProviders: providers,
      inputSummary: { texts: 2, images: 1 },
      referenceAssetCount: 3,
      onPatchNode: () => undefined,
    }));

    expect(markup).toContain('aria-label="选择视频模型"');
    expect(markup).toContain('Seedance');
    expect(markup).toContain('VEO');
    expect(markup).toContain('可灵');
    expect(markup).toContain('Grok');
    expect(markup).toContain('连接正常');
    expect(markup).toContain('文本 2');
    expect(markup).toContain('图片/参考 3');
    expect(markup).toContain('高级设置与能力限制');
    expect(markup).not.toContain('生成视频</button>');
  });

  it('keeps selected controls out of the video node view', () => {
    expect(videoPreviewNodeView.renderSelectedControls).toBeUndefined();
  });
});
