import { describe, expect, it } from 'vitest';
import { createDefaultImageSkillConfig, resolveImageSkill } from './imageSkillRegistry';
import {
  buildPromptVariantRequest,
  createFallbackPromptVariants,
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
