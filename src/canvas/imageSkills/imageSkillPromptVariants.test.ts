import { describe, expect, it } from 'vitest';
import { createDefaultImageSkillConfig, resolveImageSkill } from './imageSkillRegistry';
import {
  buildPromptVariantRequest,
  createFallbackPromptVariants,
  parsePromptVariants,
} from './imageSkillPromptVariants';

describe('imageSkillPromptVariants', () => {
  it('creates three distinct local fallback directions', () => {
    const variants = createFallbackPromptVariants(
      createDefaultImageSkillConfig('product-scene', '保留包装，放入森林场景'),
    );

    expect(variants).toHaveLength(3);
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

    expect(request).toContain('三个方向必须有明确差异');
    expect(request).toContain('每个 Prompt 必须自包含');
    expect(request).toContain('森林场景');
  });
});
