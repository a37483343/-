import { describe, expect, it } from 'vitest';
import { createDefaultImageSkillConfig, resolveImageSkill } from './imageSkillRegistry';
import {
  buildImageSkillAssistantRequest,
  buildPromptVariantRequest,
  completeImageSkillPromptVariants,
  createFreePromptVariants,
  createFallbackPromptVariants,
  createImageSkillAssistantFallbackVariants,
  isImageSkillContinuationConfirmation,
  parsePromptVariants,
  parseImageSkillAssistantResponse,
} from './imageSkillPromptVariants';

describe('imageSkillPromptVariants', () => {
  it('creates ten distinct local fallback directions', () => {
    const variants = createFallbackPromptVariants(
      createDefaultImageSkillConfig('product-scene', '保留包装，放入森林场景'),
    );

    expect(variants).toHaveLength(10);
    variants.splice(3);
    expect(variants.map((variant) => variant.title)).toEqual(['稳妥转化', '氛围质感', '创意突破']);
    expect(variants.every((variant) => variant.selected)).toBe(true);
    expect(variants.every((variant) => variant.prompt.includes('保留包装'))).toBe(true);
  });

  it('parses structured model output and falls back when the response is invalid', () => {
    const fallback = createFallbackPromptVariants(createDefaultImageSkillConfig('product-scene', '森林场景'));
    const parsed = parsePromptVariants(JSON.stringify({
      prompts: [
        { title: '方向 A', description: '说明 A', prompt: '完整 Prompt A' },
        { title: '方向 B', description: '说明 B', prompt: '完整 Prompt B' },
        { title: '方向 C', description: '说明 C', prompt: '完整 Prompt C' },
      ],
    }), fallback);

    expect(parsed.map((variant) => variant.prompt)).toEqual(['完整 Prompt A', '完整 Prompt B', '完整 Prompt C']);
    expect(parsePromptVariants('not json', fallback)).toBe(fallback);
  });

  it('asks the model for self-contained differentiated prompts', () => {
    const draft = createDefaultImageSkillConfig('product-scene', '森林场景');
    const request = buildPromptVariantRequest(resolveImageSkill(draft.skillId), draft);

    expect(request).toContain('所有方案必须有明确差异');
    expect(request).toContain('每个 Prompt 必须自包含');
    expect(request).toContain('森林场景');
  });
  it('parses the assistant reply and prompt list together', () => {
    const fallback = createFallbackPromptVariants(createDefaultImageSkillConfig('product-scene', 'test'));
    const parsed = parseImageSkillAssistantResponse(JSON.stringify({
      reply: 'Created two directions.',
      prompts: [
        { title: 'A', prompt: 'Prompt A' },
        { title: 'B', prompt: 'Prompt B' },
      ],
    }), fallback, 2);

    expect(parsed.reply).toBe('Created two directions.');
    expect(parsed.prompts.map((variant) => variant.prompt)).toEqual(['Prompt A', 'Prompt B']);
  });

  it('forbids paginating a resolved Skill sequence', () => {
    const skill = {
      ...resolveImageSkill('product-scene'),
      instruction: '完整输出10屏跨境电商主图。',
    };
    const draft = createDefaultImageSkillConfig(skill.id, 'Amazon US');
    const request = buildImageSkillAssistantRequest(skill, draft, 1, 10, {
      mode: 'sequence',
      unitLabel: '屏',
      count: 10,
      countSource: 'skill',
    });

    expect(request).toContain('Never paginate a sequence');
    expect(request).toContain('ask whether to continue');
    expect(request).toContain('return exactly 10 prompts');
  });

  it('does not send a stale count of two when the application has not read a count from the Skill', () => {
    const skill = {
      ...resolveImageSkill('product-scene'),
      instruction: '严格按照本 Skill 的完整流程输出全部页面，不得省略。',
    };
    const draft = createDefaultImageSkillConfig(skill.id, '日本 Amazon');
    const request = buildImageSkillAssistantRequest(skill, draft, 1, 2, {
      mode: 'sequence',
      unitLabel: '屏',
      count: 2,
      countSource: 'assistant',
    }, false);

    expect(request).not.toContain('The required output is 2');
    expect(request).not.toContain('return exactly 2 prompts');
    expect(request).toContain('Ignore saved, default, manual, and previous plan counts');
    expect(request).toContain('the complete Skill is authoritative');
  });

  it('recognizes a model question asking permission to continue screens 3-10', () => {
    expect(isImageSkillContinuationConfirmation({
      reply: '已完成前2屏，是否继续生成3-10屏？',
      missingFields: [],
      quickReplies: ['继续生成3-10屏'],
    })).toBe(true);
    expect(isImageSkillContinuationConfirmation({
      reply: '请选择目标平台。',
      missingFields: ['目标平台'],
      quickReplies: ['Amazon US', 'TikTok Shop'],
    })).toBe(false);
  });

  it('keeps numbered screen prompts as separate free-generation tasks', () => {
    const prompts = Array.from({ length: 10 }, (_, index) => `第${index + 1}屏 | 页面 ${index + 1}\n完整提示词 ${index + 1}`).join('\n');
    const variants = createFreePromptVariants(prompts);

    expect(variants).toHaveLength(10);
    expect(variants[9].prompt).toContain('第10屏');
  });

  it('keeps blank-line paragraphs inside each numbered free-generation task', () => {
    const prompts = Array.from({ length: 10 }, (_, index) => (
      `\u7b2c${index + 1}\u5c4f | Page ${index + 1}\n\n`
      + `\u63d0\u793a\u8bcd\uff1aComplete prompt ${index + 1}\n\n`
      + `\u7ec6\u8282\uff1aKeep this paragraph in task ${index + 1}`
    )).join('\n\n');
    const variants = createFreePromptVariants(prompts);

    expect(variants).toHaveLength(10);
    expect(variants[0].prompt).toContain('Complete prompt 1');
    expect(variants[0].prompt).toContain('Keep this paragraph in task 1');
    expect(variants[9].prompt).toContain('Complete prompt 10');
  });

  it('keeps the assistant resolved sequence count with the generated plans', () => {
    const fallback = createFallbackPromptVariants(createDefaultImageSkillConfig('product-scene', 'test'));
    const prompts = Array.from({ length: 10 }, (_, index) => ({
      title: `第${index + 1}屏`,
      prompt: `Prompt ${index + 1}`,
    }));
    const parsed = parseImageSkillAssistantResponse(JSON.stringify({
      stage: 'ready',
      outputSpec: { mode: 'sequence', unitLabel: '屏', count: 10, countSource: 'skill' },
      prompts,
    }), fallback, 30);

    expect(parsed.outputSpec).toEqual({ mode: 'sequence', unitLabel: '屏', count: 10, countSource: 'skill' });
    expect(parsed.prompts).toHaveLength(10);
  });

  it('builds ten separate fallback plans from numbered Skill screens', () => {
    const baseSkill = resolveImageSkill('product-scene');
    const skill = {
      ...baseSkill,
      title: '跨境电商视觉策划师',
      instruction: Array.from({ length: 10 }, (_, index) => (
        `第${index + 1}屏 | 页面主题 ${index + 1}\n提示词：只生成第${index + 1}屏的完整画面。`
      )).join('\n\n'),
    };
    const draft = createDefaultImageSkillConfig(skill.id, 'Amazon US');
    const variants = createImageSkillAssistantFallbackVariants(skill, draft, '', 10);

    expect(variants).toHaveLength(10);
    expect(variants[0].title).toContain('第1屏');
    expect(variants[9].title).toContain('第10屏');
    expect(variants[9].prompt).toContain('只生成第10屏');
    expect(variants[9].prompt).not.toContain('只生成第1屏');
  });

  it('fills a partial model response to the exact Skill count', () => {
    const fallback = Array.from({ length: 10 }, (_, index) => ({
      id: `fallback-${index + 1}`,
      title: `第${index + 1}屏`,
      prompt: `Fallback ${index + 1}`,
      selected: true,
    }));
    const primary = fallback.slice(0, 2).map((variant, index) => ({
      ...variant,
      id: `model-${index + 1}`,
      prompt: `Model ${index + 1}`,
    }));
    const completed = completeImageSkillPromptVariants(primary, fallback, 10);

    expect(completed).toHaveLength(10);
    expect(completed[0].prompt).toBe('Model 1');
    expect(completed[1].prompt).toBe('Model 2');
    expect(completed[9].prompt).toBe('Fallback 10');
  });

  it('merges model pages 3-4 by screen number without replacing existing pages 1-2', () => {
    const variants = (prefix: string, from: number, to: number) => Array.from(
      { length: to - from + 1 },
      (_, index) => {
        const number = from + index;
        return {
          id: `${prefix}-${number}`,
          title: `第${number}屏 | 页面 ${number}`,
          prompt: `${prefix} ${number}`,
          selected: true,
        };
      },
    );
    const completed = completeImageSkillPromptVariants(
      variants('model', 3, 4),
      variants('fallback', 1, 10),
      10,
      variants('existing', 1, 2),
    );

    expect(completed).toHaveLength(10);
    expect(completed.map((variant) => variant.prompt)).toEqual([
      'existing 1',
      'existing 2',
      'model 3',
      'model 4',
      'fallback 5',
      'fallback 6',
      'fallback 7',
      'fallback 8',
      'fallback 9',
      'fallback 10',
    ]);
  });

  it('keeps plans hidden while the assistant needs more input', () => {
    const fallback = createFallbackPromptVariants(createDefaultImageSkillConfig('product-scene', 'test'));
    const parsed = parseImageSkillAssistantResponse(JSON.stringify({
      stage: 'needs-input',
      reply: 'Where will this image be used?',
      imageFindings: ['White footwear product'],
      imageSummary: { title: 'White footwear', subtitle: 'Product reference' },
      missingFields: ['target channel'],
      quickReplies: ['Amazon', 'TikTok Shop'],
      prompts: [],
    }), fallback, 3);

    expect(parsed.stage).toBe('needs-input');
    expect(parsed.prompts).toEqual([]);
    expect(parsed.imageFindings).toEqual(['White footwear product']);
    expect(parsed.imageSummary).toEqual({ title: 'White footwear', subtitle: 'Product reference' });
    expect(parsed.missingFields).toEqual(['target channel']);
    expect(parsed.quickReplies).toEqual(['Amazon', 'TikTok Shop']);
  });

});
