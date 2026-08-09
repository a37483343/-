import { describe, expect, it } from 'vitest';
import {
  compileImageSkillPrompt,
  createDefaultImageSkillConfig,
  normalizeCanvasImageSkillConfig,
  normalizePinnedImageSkillIds,
  suggestImageSkillBrief,
} from './imageSkillRegistry';

describe('imageSkillRegistry', () => {
  it('creates task defaults from the selected skill', () => {
    const config = createDefaultImageSkillConfig('white-background', '保留瓶身标签');

    expect(config).toMatchObject({
      skillId: 'white-background',
      platform: 'taobao',
      stylePreset: 'minimal-studio',
      brief: '保留瓶身标签',
    });
  });

  it('compiles business fields into a runnable prompt', () => {
    const prompt = compileImageSkillPrompt({
      skillId: 'social-cover',
      skillVersion: 1,
      platform: 'xiaohongshu',
      stylePreset: 'morning-light',
      brief: '夏季新品发布，右上留白',
      quickRequirements: ['保持包装文字', '预留文案区'],
    });

    expect(prompt).toContain('社媒封面');
    expect(prompt).toContain('小红书');
    expect(prompt).toContain('夏季新品发布，右上留白');
    expect(prompt).toContain('保持包装文字；预留文案区');
    expect(prompt).toContain('无水印');
  });

  it('omits platform and style prompt sections when a skill has no defaults', () => {
    const prompt = compileImageSkillPrompt({
      skillId: 'product-scene',
      skillVersion: 1,
      platform: 'none',
      stylePreset: 'none',
      brief: '只执行技能规则，不绑定平台或视觉风格。',
    });

    expect(prompt).not.toContain('投放要求：');
    expect(prompt).not.toContain('视觉风格：');
    expect(prompt).toContain('只执行技能规则');
  });

  it('normalizes optional workbench inputs without breaking older configs', () => {
    expect(normalizeCanvasImageSkillConfig({
      skillId: 'product-scene',
      skillVersion: 1,
      platform: 'xiaohongshu',
      stylePreset: 'forest-fresh',
      brief: '',
      referenceSlots: { product: ' asset-1 ', unknown: 'ignored' },
      quickRequirements: ['保持包装文字', '保持包装文字', '', 42],
    })).toMatchObject({
      referenceSlots: { product: 'asset-1' },
      quickRequirements: ['保持包装文字'],
    });
  });

  it('preserves concurrency values up to the full Skill plan limit', () => {
    expect(normalizeCanvasImageSkillConfig({
      skillId: 'product-scene',
      skillVersion: 1,
      platform: 'xiaohongshu',
      stylePreset: 'forest-fresh',
      brief: '十屏任务',
      generationConcurrency: 10,
    })?.generationConcurrency).toBe(10);
  });

  it('keeps valid Prompt variants and drops empty ones', () => {
    expect(normalizeCanvasImageSkillConfig({
      skillId: 'product-scene',
      skillVersion: 1,
      platform: 'xiaohongshu',
      stylePreset: 'forest-fresh',
      brief: '森林场景',
      promptVariants: [
        { id: 'a', title: '稳妥转化', prompt: '  完整 Prompt A  ', selected: true },
        { id: 'b', title: '空方案', prompt: '   ', selected: true },
        { id: 'c', title: '创意突破', prompt: '完整 Prompt C', selected: false },
      ],
    })?.promptVariants).toEqual([
      { id: 'a', title: '稳妥转化', prompt: '完整 Prompt A', selected: true },
      { id: 'c', title: '创意突破', prompt: '完整 Prompt C', selected: false },
    ]);
  });

  it('preserves structured recognition details in saved conversations', () => {
    const normalized = normalizeCanvasImageSkillConfig({
      skillId: 'product-scene',
      skillVersion: 1,
      platform: 'xiaohongshu',
      stylePreset: 'forest-fresh',
      brief: '识别商品图',
      conversation: {
        id: 'conversation-1',
        updatedAt: '2026-08-05T00:00:00.000Z',
        messages: [{
          id: 'message-1',
          role: 'assistant',
          content: '还需要确认目标平台。',
          createdAt: '2026-08-05T00:00:00.000Z',
          status: 'needs-input',
          findings: ['浅色鞋类产品'],
          missingFields: ['目标平台'],
          imageSummary: {
            title: '洞洞鞋三视尺寸图',
            subtitle: '浅米色 · 产品结构图',
          },
        }],
      },
    });

    expect(normalized?.conversation?.messages[0]).toMatchObject({
      missingFields: ['目标平台'],
      imageSummary: {
        title: '洞洞鞋三视尺寸图',
        subtitle: '浅米色 · 产品结构图',
      },
    });
  });

  it('creates an editable business brief from the current skill defaults', () => {
    expect(suggestImageSkillBrief(createDefaultImageSkillConfig('product-scene')))
      .toContain('适配小红书');
  });

  it('keeps unknown skill ids loadable for forward compatibility', () => {
    expect(normalizeCanvasImageSkillConfig({
      skillId: 'future-local-skill',
      skillVersion: 3,
      platform: 'custom-platform',
      stylePreset: 'custom-style',
      brief: '未来技能输入',
    })).toEqual({
      skillId: 'future-local-skill',
      skillVersion: 3,
      platform: 'custom-platform',
      stylePreset: 'custom-style',
      brief: '未来技能输入',
    });
  });

  it('limits pinned skills to known entries', () => {
    expect(normalizePinnedImageSkillIds([
      'product-scene',
      'unknown',
      'product-scene',
      'social-cover',
    ])).toEqual(['product-scene', 'social-cover']);
  });
});
