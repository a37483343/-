import { describe, expect, it } from 'vitest';
import {
  IMAGE_SKILL_PLATFORMS,
  compileImageSkillPrompt,
  createDefaultImageSkillConfig,
  mergeImageSkillDefinitions,
  normalizeCanvasImageSkillConfig,
  normalizePinnedImageSkillIds,
  resolveImageSkill,
  suggestImageSkillBrief,
} from './imageSkillRegistry';
import { resolveImageSkillOutputSpec } from './imageSkillOutputSpec';

describe('imageSkillRegistry', () => {
  it('falls back to Prompt diagnosis when a retired system Skill is requested', () => {
    const config = createDefaultImageSkillConfig('white-background', '保留瓶身标签');

    expect(config).toMatchObject({
      skillId: 'prompt-diagnosis',
      platform: 'xiaohongshu',
      stylePreset: 'none',
      brief: '保留瓶身标签',
    });
  });

  it('exposes only the supported operations platforms in product order', () => {
    expect(IMAGE_SKILL_PLATFORMS.map(({ id, label }) => ({ id, label }))).toEqual([
      { id: 'douyin', label: '抖音' },
      { id: 'amazon', label: '亚马逊' },
      { id: 'taobao', label: '淘宝' },
      { id: 'xiaohongshu', label: '小红书' },
      { id: 'none', label: '无' },
    ]);
  });

  it('drops persisted local overrides whose ids belong to retired system Skills', () => {
    const localOverride = {
      ...resolveImageSkill(),
      id: 'social-cover',
      kind: 'image-generate' as const,
      version: 9,
      title: '本地小红书封面',
      instruction: '严格执行本地已发布的小红书封面规则。',
    };

    expect(mergeImageSkillDefinitions([localOverride], [])).not.toContainEqual(localOverride);
    expect(mergeImageSkillDefinitions([localOverride], []))
      .not.toContainEqual(expect.objectContaining({ id: 'social-cover' }));
  });

  it('exposes Prompt diagnosis as the only bundled system Skill', () => {
    const skill = resolveImageSkill();
    const config = createDefaultImageSkillConfig(skill.id, '检查一段运营提示词');

    expect(skill.id).toBe('prompt-diagnosis');
    expect(skill.kind).toBe('prompt-diagnosis');
    expect(config).toMatchObject({
      skillId: 'prompt-diagnosis',
    });
    expect(resolveImageSkillOutputSpec(skill, config)).toEqual({
      mode: 'alternatives',
      unitLabel: '个',
      count: 3,
      countSource: 'default',
    });
  });

  it('compiles business fields into a runnable prompt', () => {
    const prompt = compileImageSkillPrompt({
      skillId: 'prompt-diagnosis',
      skillVersion: 1,
      platform: 'xiaohongshu',
      stylePreset: 'morning-light',
      brief: '夏季新品发布，右上留白',
      quickRequirements: ['保持包装文字', '预留文案区'],
    });

    expect(prompt).toContain('Prompt 诊断');
    expect(prompt).toContain('小红书');
    expect(prompt).toContain('夏季新品发布，右上留白');
    expect(prompt).toContain('保持包装文字；预留文案区');
    expect(prompt).toContain('不添加 Skill 未要求的水印');
    expect(prompt).not.toContain('浴室晨光');
  });

  it('omits the platform prompt section when a skill has no platform default', () => {
    const prompt = compileImageSkillPrompt({
      skillId: 'product-scene',
      skillVersion: 1,
      platform: 'custom-platform',
      stylePreset: 'custom-style',
      brief: '只执行技能规则，不绑定平台或视觉风格。',
    });

    expect(prompt).not.toContain('投放要求：');
    expect(prompt).toContain('只执行技能规则');
  });

  it('normalizes optional workbench inputs without breaking older configs', () => {
    const config = normalizeCanvasImageSkillConfig({
      skillId: 'product-scene',
      skillVersion: 1,
      platform: 'xiaohongshu',
      stylePreset: 'forest-fresh',
      brief: '',
      referenceSlots: { product: ' asset-1 ', unknown: 'ignored' },
      quickRequirements: ['保持包装文字', '保持包装文字', '', 42],
    });

    expect(config).toMatchObject({
      platform: 'xiaohongshu',
      stylePreset: 'none',
      referenceSlots: { product: 'asset-1' },
      quickRequirements: ['保持包装文字'],
    });
  });

  it('drops retired platform and style values from older projects', () => {
    expect(normalizeCanvasImageSkillConfig({
      skillId: 'product-scene',
      skillVersion: 1,
      platform: 'shopify',
      stylePreset: 'forest-fresh',
      brief: '',
    })).toMatchObject({
      platform: 'none',
      stylePreset: 'none',
    });
  });

  it('preserves the plan signature used to reject stale Skill plans', () => {
    expect(normalizeCanvasImageSkillConfig({
      skillId: 'product-scene',
      skillVersion: 1,
      platform: 'xiaohongshu',
      stylePreset: 'forest-fresh',
      brief: '森林场景',
      promptPlanSignature: ' skill-plan-v1-test ',
    })?.promptPlanSignature).toBe('skill-plan-v1-test');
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
        phase: 'planning',
        recognitionAssetSignature: 'asset-product-1|asset-style-1',
        recognitionCompletedAt: '2026-08-05T00:00:00.000Z',
        recognitionAcceptedAt: '2026-08-05T00:01:00.000Z',
        planningStartedAt: '2026-08-05T00:02:00.000Z',
        visibleFactsContinuationUsed: true,
        updatedAt: '2026-08-05T00:00:00.000Z',
        messages: [{
          id: 'message-1',
          role: 'assistant',
          content: '还需要确认目标平台。',
          createdAt: '2026-08-05T00:00:00.000Z',
          status: 'needs-input',
          quickReplies: Array.from({ length: 8 }, (_, index) => `方案 ${index + 1}`),
          quickReplyGroups: [{
            id: 'platform-choice',
            label: '目标平台',
            mode: 'single',
            choices: [{
              id: 'platform-1',
              key: 'platform-one',
              title: '按 Skill 规则执行',
              facts: { 平台: '当前 Skill 定义' },
              reply: '按 Skill 规则执行',
            }],
          }],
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
      quickReplies: Array.from({ length: 8 }, (_, index) => `方案 ${index + 1}`),
      quickReplyGroups: [{
        id: 'platform-choice',
        choices: [{
          key: 'platform-one',
          title: '按 Skill 规则执行',
          facts: { 平台: '当前 Skill 定义' },
          reply: '按 Skill 规则执行',
        }],
      }],
      missingFields: ['目标平台'],
      imageSummary: {
        title: '洞洞鞋三视尺寸图',
        subtitle: '浅米色 · 产品结构图',
      },
    });
    expect(normalized?.conversation).toMatchObject({
      phase: 'planning',
      recognitionAssetSignature: 'asset-product-1|asset-style-1',
      recognitionCompletedAt: '2026-08-05T00:00:00.000Z',
      recognitionAcceptedAt: '2026-08-05T00:01:00.000Z',
      planningStartedAt: '2026-08-05T00:02:00.000Z',
      visibleFactsContinuationUsed: true,
    });
  });

  it('preserves an empty fresh session so clearing a conversation remains isolated after reload', () => {
    const normalized = normalizeCanvasImageSkillConfig({
      skillId: 'product-scene',
      skillVersion: 1,
      platform: 'xiaohongshu',
      stylePreset: 'forest-fresh',
      brief: '',
      conversation: {
        id: 'session-new',
        sessionId: 'session-new',
        assistantId: 'image-skill-task-assistant',
        skillId: 'product-scene',
        skillVersion: 1,
        messages: [],
        updatedAt: '2026-08-09T00:00:00.000Z',
      },
    });

    expect(normalized?.conversation).toEqual({
      id: 'session-new',
      sessionId: 'session-new',
      assistantId: 'image-skill-task-assistant',
      skillId: 'product-scene',
      skillVersion: 1,
      messages: [],
      updatedAt: '2026-08-09T00:00:00.000Z',
    });
  });

  it('creates an editable business brief from the current skill defaults', () => {
    expect(suggestImageSkillBrief(createDefaultImageSkillConfig('product-scene')))
      .toContain('适配小红书');
  });

  it('keeps unknown skill ids loadable while retiring unsupported output options', () => {
    expect(normalizeCanvasImageSkillConfig({
      skillId: 'future-local-skill',
      skillVersion: 3,
      platform: 'none',
      stylePreset: 'none',
      brief: '未来技能输入',
    })).toEqual({
      skillId: 'future-local-skill',
      skillVersion: 3,
      platform: 'none',
      stylePreset: 'none',
      brief: '未来技能输入',
    });
  });

  it('does not activate the first historical product when the workspace is pending', () => {
    const saved = createDefaultImageSkillConfig('free-generate', 'Saved product');
    expect(normalizeCanvasImageSkillConfig({
      ...createDefaultImageSkillConfig('free-generate'),
      ...saved,
      productBatches: [{
        id: 'product-a',
        title: 'Saved product',
        referenceAssetIds: [],
        createdAt: '2026-08-18T00:00:00.000Z',
        updatedAt: '2026-08-18T00:00:00.000Z',
        draft: saved,
      }],
    })?.activeProductBatchId).toBeUndefined();
  });

  it('limits pinned skills to known entries', () => {
    expect(normalizePinnedImageSkillIds([
      'prompt-diagnosis',
      'unknown',
      'prompt-diagnosis',
      'social-cover',
    ])).toEqual(['prompt-diagnosis']);
  });
});
