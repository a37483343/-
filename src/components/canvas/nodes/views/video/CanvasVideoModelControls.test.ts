import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createDefaultVideoGenerationConfig } from '../../../../../store/workflow/workflowDefaults';
import { CanvasVideoModelControls } from './CanvasVideoModelControls';

function renderControls(providerId: string) {
  return renderToStaticMarkup(createElement(CanvasVideoModelControls, {
    config: createDefaultVideoGenerationConfig(providerId),
    onPatchConfig: () => undefined,
  }));
}

function renderKlingOperation(operation: 'reference-to-video' | 'video-edit') {
  const config = createDefaultVideoGenerationConfig('kling-official');
  return renderToStaticMarkup(createElement(CanvasVideoModelControls, {
    config: {
      ...config,
      video: config.video ? { ...config.video, operation } : undefined,
    },
    onPatchConfig: () => undefined,
  }));
}

describe('CanvasVideoModelControls', () => {
  it('renders Seedance 2.0 task controls and no unsupported fixed-camera option', () => {
    const markup = renderControls('volcengine-seedance');

    expect(markup).toContain('<details class="generator-video-advanced-section">');
    expect(markup).toContain('<summary>高级设置与能力限制</summary>');
    expect(markup).toContain('<span>智能时长</span>');
    expect(markup).toContain('<span>返回尾帧</span>');
    expect(markup).toContain('aria-label="Seedance 任务优先级"');
    expect(markup).toContain('aria-label="Seedance 任务过期时间"');
    expect(markup).not.toContain('<span>固定镜头</span>');
  });

  it('renders MiniMax H3 Context-IR and 768P/2K capabilities', () => {
    const markup = renderControls('minimax-h3');

    expect(markup).toContain('Context-IR');
    expect(markup).toContain('MiniMax H3');
    expect(markup).toContain('768P/2K');
    expect(markup).not.toContain('<span>生成音频</span>');
  });

  it('renders Kling O3 quality, native-audio, multi-shot and resolution controls', () => {
    const markup = renderControls('kling-official');

    expect(markup).toContain('aria-label="视频清晰度"');
    expect(markup).toContain('<span>生成音频</span>');
    expect(markup).toContain('<span>多镜头</span>');
    expect(markup).not.toContain('aria-label="负面提示词"');
    expect(markup).toContain('aria-label="视频质量模式"');
    expect(markup).toContain('Kling O3');
  });

  it('renders Kling O3 reference generation without removed 3.0 controls', () => {
    const markup = renderKlingOperation('reference-to-video');

    expect(markup).toContain('aria-label="视频清晰度"');
    expect(markup).not.toContain('aria-label="可灵动作控制角色朝向"');
    expect(markup).not.toContain('aria-label="可灵对口型人脸序号"');
  });

  it('renders Kling O3 editing with the original-audio switch', () => {
    const markup = renderKlingOperation('video-edit');

    expect(markup).toContain('<span>保留原视频声音</span>');
    expect(markup).not.toContain('aria-label="视频时长"');
    expect(markup).toContain('Kling O3 编辑模式');
  });
});
