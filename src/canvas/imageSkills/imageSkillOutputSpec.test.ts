import { describe, expect, it } from 'vitest';
import { createDefaultImageSkillConfig, resolveImageSkill } from './imageSkillRegistry';
import {
  resolveImageSkillOutputSpec,
  resolveImageSkillRefreshOutputSpec,
} from './imageSkillOutputSpec';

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

  it('recognizes Chinese-number Skill counts instead of falling back to a saved count of two', () => {
    const chineseCountSkill = {
      ...sequenceSkill,
      instruction: '完整输出十屏跨境电商详情页，从第一屏连续执行到第十屏。',
      outputPolicy: {
        mode: 'sequence' as const,
        unitLabel: '屏',
        countMode: 'fixed' as const,
        defaultCount: 2,
      },
    };
    const draft = createDefaultImageSkillConfig(chineseCountSkill.id, '日本 Amazon');

    expect(resolveImageSkillOutputSpec(chineseCountSkill, draft)).toMatchObject({
      mode: 'sequence',
      count: 10,
      countSource: 'skill',
    });
  });

  it('recognizes prompt-paragraph counts commonly used by imported Skills', () => {
    const promptParagraphSkill = {
      ...sequenceSkill,
      instruction: 'Generate ten square image-generation prompt paragraphs for the complete overseas listing.',
    };
    const draft = createDefaultImageSkillConfig(promptParagraphSkill.id, '日本 Amazon');

    expect(resolveImageSkillOutputSpec(promptParagraphSkill, draft)).toMatchObject({
      count: 10,
      countSource: 'skill',
    });
  });

  it('does not mistake GPT Image 2 for a two-prompt deliverable count', () => {
    const coverSkill = {
      ...sequenceSkill,
      description: 'Creates GPT Image 2 prompts for complete finished covers.',
      instruction: '直接生成一张包含标题、视觉锚点与产品主体的小红书完整成品封面。',
      outputPolicy: {
        mode: 'alternatives' as const,
        unitLabel: '张',
        countMode: 'fixed' as const,
        defaultCount: 1,
      },
      assistantPolicy: {
        solutionCount: 1,
      },
    };
    const draft = createDefaultImageSkillConfig(coverSkill.id, '用产品图生成封面');

    expect(resolveImageSkillOutputSpec(coverSkill, draft)).toEqual({
      mode: 'alternatives',
      unitLabel: '张',
      count: 1,
      countSource: 'skill',
    });
  });

  it('uses the highest numbered screen when a Skill lists every screen separately', () => {
    const skillWithNumberedSections = {
      ...sequenceSkill,
      instruction: Array.from(
        { length: 10 },
        (_, index) => `第${index + 1}屏：详情页画面 ${index + 1}`,
      ).join('\n'),
    };
    const draft = createDefaultImageSkillConfig(skillWithNumberedSections.id, 'Amazon 商品详情页');

    expect(resolveImageSkillOutputSpec(skillWithNumberedSections, draft)).toMatchObject({
      mode: 'sequence',
      unitLabel: '屏',
      count: 10,
      countSource: 'skill',
    });
  });

  it('does not let an auto default of one override a ten-screen Skill instruction', () => {
    const skillWithEditorDefault = {
      ...sequenceSkill,
      outputPolicy: {
        mode: 'sequence' as const,
        unitLabel: '屏',
        countMode: 'auto' as const,
        defaultCount: 1,
      },
    };
    const draft = createDefaultImageSkillConfig(skillWithEditorDefault.id, 'Amazon 商品详情页');

    expect(resolveImageSkillOutputSpec(skillWithEditorDefault, draft)).toMatchObject({
      mode: 'sequence',
      unitLabel: '屏',
      count: 10,
      countSource: 'skill',
    });
  });

  it('ignores transient refresh text and stale assistant counts', () => {
    const draft = {
      ...createDefaultImageSkillConfig(sequenceSkill.id, '请基于当前素材重新整理一组方案。'),
      outputSpec: {
        mode: 'sequence' as const,
        unitLabel: '屏',
        count: 1,
        countSource: 'assistant' as const,
      },
    };

    expect(resolveImageSkillRefreshOutputSpec(sequenceSkill, draft)).toEqual({
      mode: 'sequence',
      unitLabel: '屏',
      count: 10,
      countSource: 'skill',
    });
  });

  it('replaces an old one-screen assistant estimate with the current Skill requirement', () => {
    const draft = {
      ...createDefaultImageSkillConfig(sequenceSkill.id, 'Amazon 商品详情页'),
      outputSpec: {
        mode: 'sequence' as const,
        unitLabel: '屏',
        count: 1,
        countSource: 'assistant' as const,
      },
    };

    expect(resolveImageSkillOutputSpec(sequenceSkill, draft)).toMatchObject({
      mode: 'sequence',
      count: 10,
      countSource: 'skill',
    });
  });

  it('does not trust a persisted model count mislabeled as a user choice', () => {
    const draft = {
      ...createDefaultImageSkillConfig(sequenceSkill.id, 'Amazon 商品详情页'),
      outputSpec: {
        mode: 'sequence' as const,
        unitLabel: '屏',
        count: 2,
        countSource: 'user' as const,
      },
    };

    expect(resolveImageSkillOutputSpec(sequenceSkill, draft)).toMatchObject({
      mode: 'sequence',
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

  it('keeps an explicit manual count for a Skill without a fixed sequence contract', () => {
    const alternativesSkill = {
      ...sequenceSkill,
      instruction: '根据素材生成若干个相互独立的视觉方向。',
    };
    const draft = {
      ...createDefaultImageSkillConfig(alternativesSkill.id, '品牌详情页'),
      desiredPromptCountMode: 'manual' as const,
      desiredPromptCount: 6,
    };
    expect(resolveImageSkillOutputSpec(alternativesSkill, draft)).toMatchObject({
      count: 6,
      countSource: 'manual',
    });
  });

  it('treats a legacy implicit one-item policy as a dynamic default', () => {
    const importedSkill = {
      ...sequenceSkill,
      instruction: 'Create the hero visual, feature breakdown, materials section, usage scene, and purchase summary as separate deliverables.',
      outputPolicy: {
        mode: 'alternatives' as const,
        unitLabel: '张',
        countMode: 'fixed' as const,
        defaultCount: 1,
        maxCount: 1,
      },
    };
    const draft = {
      ...createDefaultImageSkillConfig(importedSkill.id, '电商详情页'),
      outputSpec: {
        mode: 'alternatives' as const,
        unitLabel: '张',
        count: 1,
        countSource: 'skill' as const,
      },
    };

    expect(resolveImageSkillOutputSpec(importedSkill, draft)).toMatchObject({
      count: 1,
      countSource: 'default',
    });
  });

  it('keeps an explicitly authored one-item policy fixed', () => {
    const importedSkill = {
      ...sequenceSkill,
      instruction: 'Create the requested visual according to the operator brief.',
      outputPolicy: {
        mode: 'alternatives' as const,
        unitLabel: '张',
        countMode: 'fixed' as const,
        countOrigin: 'explicit' as const,
        defaultCount: 1,
        maxCount: 1,
      },
    };
    const draft = createDefaultImageSkillConfig(importedSkill.id, '单张广告图');

    expect(resolveImageSkillOutputSpec(importedSkill, draft)).toMatchObject({
      count: 1,
      countSource: 'skill',
    });
  });

  it('does not misread “每一屏” as a one-screen contract', () => {
    const skill = {
      ...sequenceSkill,
      instruction: '识别商品信息，为每一屏生成独立且可执行的画面方案。',
      outputPolicy: {
        mode: 'sequence' as const,
        unitLabel: '屏',
        countMode: 'fixed' as const,
        defaultCount: 10,
      },
    };
    const draft = createDefaultImageSkillConfig(skill.id, '商品详情页');

    expect(resolveImageSkillOutputSpec(skill, draft)).toMatchObject({
      mode: 'sequence',
      count: 10,
      countSource: 'skill',
    });
  });

  it('treats a single requested image as one alternative, not a page sequence', () => {
    const skill = {
      ...sequenceSkill,
      instruction: '直接生成一张完整成品封面。',
      outputPolicy: {
        mode: 'alternatives' as const,
        unitLabel: '张',
        countMode: 'fixed' as const,
        defaultCount: 1,
      },
    };
    const draft = createDefaultImageSkillConfig(skill.id, '产品封面');

    expect(resolveImageSkillOutputSpec(skill, draft)).toEqual({
      mode: 'alternatives',
      unitLabel: '张',
      count: 1,
      countSource: 'skill',
    });
  });

  it('treats a numbered Skill sequence as a fixed contract over stale manual and policy counts', () => {
    const numberedSkill = {
      ...sequenceSkill,
      instruction: Array.from({ length: 10 }, (_, index) => `第${index + 1}屏：页面 ${index + 1}`).join('\n'),
      outputPolicy: {
        mode: 'sequence' as const,
        unitLabel: '屏',
        countMode: 'fixed' as const,
        defaultCount: 2,
      },
    };
    const draft = {
      ...createDefaultImageSkillConfig(numberedSkill.id, '日本 Amazon'),
      desiredPromptCountMode: 'manual' as const,
      desiredPromptCount: 2,
      outputSpec: {
        mode: 'sequence' as const,
        unitLabel: '屏',
        count: 2,
        countSource: 'manual' as const,
      },
    };

    expect(resolveImageSkillOutputSpec(numberedSkill, draft)).toMatchObject({
      mode: 'sequence',
      count: 10,
      countSource: 'skill',
    });
  });
});
