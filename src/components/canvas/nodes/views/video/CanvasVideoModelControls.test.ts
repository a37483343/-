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

function renderKlingOperation(operation: 'motion-control' | 'lip-sync') {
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
  it('renders official VEO controls without unsupported seed or audio toggles', () => {
    const markup = renderControls('google-veo3');

    expect(markup).toContain('aria-label="负面提示词"');
    expect(markup).toContain('aria-label="VEO 人物生成策略"');
    expect(markup).toContain('VEO 3.1 会自动生成音频');
    expect(markup).not.toContain('aria-label="VEO3 随机种子"');
    expect(markup).not.toContain('<span>生成音频</span>');
  });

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

  it('renders Kling 3.0 native-audio, multi-shot and resolution controls', () => {
    const markup = renderControls('kling-official');

    expect(markup).toContain('aria-label="视频清晰度"');
    expect(markup).toContain('<span>生成音频</span>');
    expect(markup).toContain('<span>多镜头</span>');
    expect(markup).not.toContain('aria-label="负面提示词"');
    expect(markup).not.toContain('aria-label="视频质量模式"');
  });

  it('renders dedicated Kling Motion Control controls and hides irrelevant dimensions', () => {
    const markup = renderKlingOperation('motion-control');

    expect(markup).toContain('aria-label="可灵动作控制角色朝向"');
    expect(markup).toContain('<span>保留参考视频原声</span>');
    expect(markup).toContain('aria-label="视频清晰度"');
    expect(markup).not.toContain('aria-label="视频时长"');
    expect(markup).not.toContain('aria-label="视频画幅"');
    expect(markup).not.toContain('<span>多镜头</span>');
  });

  it('renders dedicated Kling Advanced Lip Sync timing controls only', () => {
    const markup = renderKlingOperation('lip-sync');

    expect(markup).toContain('aria-label="可灵对口型人脸序号"');
    expect(markup).toContain('aria-label="可灵对口型音频开始时间"');
    expect(markup).toContain('aria-label="可灵对口型音频结束时间"');
    expect(markup).toContain('aria-label="可灵对口型插入时间"');
    expect(markup).not.toContain('aria-label="视频时长"');
    expect(markup).not.toContain('aria-label="视频画幅"');
    expect(markup).not.toContain('aria-label="视频清晰度"');
    expect(markup).not.toContain('<span>生成音频</span>');
  });
});
