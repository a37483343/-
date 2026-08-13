import { createElement, createRef } from 'react';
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
  it('renders only the four product model families, provider state and connected-input summary', () => {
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
    expect(markup).toContain('MiniMax H3');
    expect(markup).toContain('可灵');
    expect(markup).toContain('Grok');
    expect(markup).not.toContain('VEO');
    expect(markup).not.toContain('Gemini Omni');
    expect(markup).not.toContain('RunningHub');
    expect(markup).toContain('连接正常');
    expect(markup).toContain('文本 2');
    expect(markup).toContain('图片/参考 3');
    expect(markup).toContain('高级设置与能力限制');
    expect(markup).not.toContain('生成视频</button>');
  });

  it('renders persisted asset-role selectors for multimodal operations', () => {
    const node = videoNode();
    const markup = renderToStaticMarkup(createElement(VideoNodeInspector, {
      node: {
        ...node,
        generationConfig: {
          ...node.generationConfig!,
          video: {
            ...node.generationConfig!.video!,
            operation: 'reference-to-video',
          },
        },
      },
      videoProviders: defaultVideoProviders,
      inputSummary: { texts: 0, images: 1, videos: 1, audios: 0 },
      referenceAssetIds: ['asset-image', 'asset-video'],
      referenceAssetCount: 2,
      onPatchNode: () => undefined,
    }));

    expect(markup).toContain('canvas-video-input-role-editor');
    expect(markup).toContain('素材 1 角色');
    expect(markup).toContain('视频 1');
  });

  it('renders the compact attached controls in the video node view', () => {
    const node = videoNode();
    const controls = videoPreviewNodeView.renderSelectedControls?.({
      node,
      metaLabel: '视频',
      config: node.generationConfig,
      videoModelPicker: createElement('button', { type: 'button' }, 'Seedance 2.0'),
      promptEditorRef: createRef<HTMLTextAreaElement>(),
      textModelPicker: null,
      inlineTextLoading: false,
      nodeRunning: false,
      canRunNode: true,
      runNodeTitle: '生成视频',
      canInlineGenerate: false,
      onPatch: () => undefined,
      onPatchConfig: () => undefined,
      onStopPointerDown: () => undefined,
      onRunNode: () => undefined,
      onRunInlineText: () => undefined,
      onNextPhase: () => undefined,
      onOpenImagePreview: () => undefined,
    });
    const markup = renderToStaticMarkup(createElement('div', null, controls));

    expect(markup).toContain('video-node-controls');
    expect(markup).toContain('Seedance 2.0');
    expect(markup).toContain('generator-video-field--compact-primary');
    expect(markup).toContain('video-node-run-button');
    expect(markup).toContain('aria-label="生成视频"');
    expect(markup).not.toContain('Video Inspector');
  });
});
