import { describe, expect, it } from 'vitest';
import { createDefaultImageSkillConfig, resolveImageSkill } from './imageSkillRegistry';
import { resolveImageSkillOutputSpec } from './imageSkillOutputSpec';

const sequenceSkill = {
  ...resolveImageSkill('product-scene'),
  title: '跨境电商视觉策划师',
  shortTitle: '跨境策划',
  description: '根据产品素材生成连续详情页。',
  instruction: '完整输出10屏跨境电商详情页，每屏对应一个独立画面。',
};

describe('resolveImageSkillOutputSpec', () => {
  it('turns a ten-screen Skill into ten sequence plans', () => {
    const draft = createDefaultImageSkillConfig(sequenceSkill.id, 'Amazon 商品详情页');
    expect(resolveImageSkillOutputSpec(sequenceSkill, draft)).toEqual({
      mode: 'sequence',
      unitLabel: '屏',
      count: 10,
      countSource: 'skill',
    });
  });

  it('gives the current operator request priority over the Skill default', () => {
    const draft = createDefaultImageSkillConfig(sequenceSkill.id, '品牌详情页');
    expect(resolveImageSkillOutputSpec(sequenceSkill, draft, '这次改成12页')).toMatchObject({
      mode: 'sequence',
      unitLabel: '页',
      count: 12,
      countSource: 'user',
    });
  });

  it('keeps an explicit manual count until auto mode is restored', () => {
    const draft = {
      ...createDefaultImageSkillConfig(sequenceSkill.id, '品牌详情页'),
      desiredPromptCountMode: 'manual' as const,
      desiredPromptCount: 6,
    };
    expect(resolveImageSkillOutputSpec(sequenceSkill, draft)).toMatchObject({
      count: 6,
      countSource: 'manual',
    });
  });
});
