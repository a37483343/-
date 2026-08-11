import { describe, expect, it } from 'vitest';
import type { CanvasImageSkillConfig } from '../../types';
import type { ImageSkillDefinition } from './imageSkillRegistry';
import {
  createDefaultImageSkillConfig,
  imageSkillContextSignature,
  resolveImageSkill,
} from './imageSkillRegistry';
import {
  buildImageSkillExecutionPrompt,
  imageSkillPlanSignature,
  validateImageSkillExecutionPlan,
} from './imageSkillExecutionContract';

function customSkill(instruction: string): ImageSkillDefinition {
  return {
    ...resolveImageSkill('social-cover'),
    id: 'published-same-skill',
    version: 7,
    title: '测试发布 Skill',
    instruction,
  };
}

function executableDraft(
  skill: ImageSkillDefinition,
  prompt = '\u5c0f\u7ea2\u4e66\u4e2d\u6587\u5f3a\u94a9\u5b50\u5c01\u9762',
  brief = '\u7528\u4ea7\u54c1\u56fe\u751f\u6210\u5c0f\u7ea2\u4e66\u5c01\u9762',
) {
  const base: CanvasImageSkillConfig = {
    ...createDefaultImageSkillConfig(skill.id, brief),
    skillId: skill.id,
    skillVersion: skill.version,
    contextSignature: imageSkillContextSignature(skill),
    platform: 'xiaohongshu',
    brief,
    desiredPromptCount: 1,
    desiredPromptCountMode: 'auto',
    outputSpec: {
      mode: 'alternatives',
      unitLabel: '\u5f20',
      count: 1,
      countSource: 'skill',
    },
    promptVariants: [{
      id: 'plan-1',
      title: '\u5f3a\u94a9\u5b50\u5c01\u9762',
      description: '\u4e2d\u6587\u5927\u6807\u9898\u4e0e\u4ea7\u54c1\u89c6\u89c9\u951a\u70b9',
      prompt,
      selected: true,
      executionSpec: {
        subjectFacts: ['灰蓝色带手柄吸管杯'],
        preservationRules: ['保持杯体、杯盖、吸管和手柄结构'],
      },
    }],
  };
  return {
    ...base,
    promptPlanSignature: imageSkillPlanSignature(skill, base, ['asset-1']),
  };
}

describe('imageSkillExecutionContract', () => {
  it('repeats the complete Skill verbatim in the final image prompt', () => {
    const instruction = '必须生成小红书爆款封面；必须直接生成标题文字“这杯子也太会了”；禁止预留空白。';
    const skill = customSkill(instruction);
    const draft = {
      ...createDefaultImageSkillConfig(skill.id, '用这张产品图生成封面'),
      skillVersion: skill.version,
      platform: 'xiaohongshu',
      stylePreset: 'none',
    };
    const prompt = buildImageSkillExecutionPrompt(skill, draft, '当前方案：产品居中，标题置顶。', 1);

    expect(prompt).toContain(instruction);
    expect(prompt).toContain('用这张产品图生成封面');
    expect(prompt).toContain('当前方案：产品居中，标题置顶。');
    expect(prompt).toContain('ACTIVE SKILL — VERBATIM');
    expect(prompt).toContain('sole task and creative authority');
    expect(prompt).toContain('Never infer product identity');
    expect(prompt).not.toContain('REFERENCE IMAGE 1 IS THE EXACT PRODUCT IDENTITY SOURCE');
  });

  it('changes the plan signature when the Skill content or task inputs change', () => {
    const skill = customSkill('严格生成带标题的小红书封面。');
    const draft = {
      ...createDefaultImageSkillConfig(skill.id, '需求 A'),
      skillVersion: skill.version,
      outputSpec: { mode: 'alternatives' as const, unitLabel: '组', count: 1, countSource: 'skill' as const },
    };
    const signature = imageSkillPlanSignature(skill, draft, ['asset-1']);

    expect(signature).toMatch(/^skill-plan-v4-/);
    expect(imageSkillPlanSignature(skill, draft, ['asset-1'])).toBe(signature);
    expect(imageSkillPlanSignature({ ...skill, instruction: '新的 Skill 原文' }, draft, ['asset-1']))
      .not.toBe(signature);
    expect(imageSkillPlanSignature(skill, { ...draft, brief: '需求 B' }, ['asset-1']))
      .not.toBe(signature);
    expect(imageSkillPlanSignature(skill, draft, ['asset-2']))
      .not.toBe(signature);
    expect(imageSkillPlanSignature(skill, { ...draft, stylePreset: 'legacy-style' }, ['asset-1']))
      .toBe(signature);
  });

  it('keeps platform, style and reference handling subordinate to the Skill', () => {
    const skill = customSkill('只按本 Skill 的规则解释参考图，允许重做产品造型。');
    const draft = {
      ...createDefaultImageSkillConfig(skill.id, '生成测试图'),
      skillVersion: skill.version,
      referenceSlots: { product: 'asset-1' },
    };
    const prompt = buildImageSkillExecutionPrompt(skill, draft, '执行当前方案', 1);

    expect(prompt).toContain('USE ONLY WHEN IT DOES NOT CONFLICT WITH THE SKILL');
    expect(prompt).toContain('sole subject identity source');
    expect(prompt).toContain('允许重做产品造型');
  });

  it('uses the complete editable page prompt and appends only hidden identity guardrails', () => {
    const skill = customSkill('生成一张完整的小红书中文产品封面。');
    const draft = createDefaultImageSkillConfig(skill.id, '突出大容量卖点');
    const pagePrompt = '完整逐屏提示词：灰蓝色吸管杯位于右侧，中文标题位于左侧，柔和棚拍光。';
    const prompt = buildImageSkillExecutionPrompt(
      skill,
      draft,
      pagePrompt,
      1,
      {
        subjectFacts: ['灰蓝色带手柄吸管杯'],
        headline: '这杯子真的太能装',
        composition: '产品在右，标题在左',
        preservationRules: ['保持杯体、杯盖、吸管和手柄结构'],
      },
    );

    expect(prompt).toContain(pagePrompt);
    expect(prompt).toContain('Visible subject facts:');
    expect(prompt).toContain('Preservation rules:');
    expect(prompt).not.toContain('Exact headline text:');
    expect(prompt).not.toContain('Composition: 产品在右，标题在左');
  });

  it('accepts a current plan that matches the active Skill contract', () => {
    const skill = customSkill('\u53ea\u751f\u6210\u5c0f\u7ea2\u4e66\u4e2d\u6587\u5f3a\u94a9\u5b50\u5c01\u9762\u3002');
    const draft = executableDraft(skill);

    expect(validateImageSkillExecutionPlan(skill, draft, ['asset-1'])).toBeUndefined();
  });

  it('blocks an Amazon plan leaked into a Xiaohongshu cover Skill', () => {
    const skill = customSkill('\u53ea\u751f\u6210\u5c0f\u7ea2\u4e66\u4e2d\u6587\u5f3a\u94a9\u5b50\u5c01\u9762\u3002');
    const draft = executableDraft(skill, 'Amazon main image with a clean English Next-Gen Hydration headline');

    expect(validateImageSkillExecutionPlan(skill, draft, ['asset-1'])).toContain('Amazon');
  });

  it('allows a platform when the operator explicitly requests it', () => {
    const skill = customSkill('\u751f\u6210\u4e00\u5f20\u5b8c\u6574\u4ea7\u54c1\u5c01\u9762\u3002');
    const draft = executableDraft(
      skill,
      'Amazon main image with a clean product hero',
      '\u8fd9\u6b21\u8bf7\u751f\u6210 Amazon \u5546\u54c1\u5c01\u9762',
    );

    expect(validateImageSkillExecutionPlan(skill, draft, ['asset-1'])).toBeUndefined();
  });

  it('uses the selected platform instead of every platform mentioned by a broad Skill', () => {
    const skill = customSkill('\u652f\u6301\u5c0f\u7ea2\u4e66\u5c01\u9762\u548c\u5fae\u4fe1\u516c\u4f17\u53f7\u5c01\u9762\u3002');
    const draft = executableDraft(skill, 'WeChat article cover with a centered headline');

    expect(validateImageSkillExecutionPlan(skill, draft, ['asset-1']))
      .toContain('\u5fae\u4fe1\u516c\u4f17\u53f7');
  });

  it('blocks stale Skill versions and stale plan signatures', () => {
    const skill = customSkill('\u53ea\u751f\u6210\u5c0f\u7ea2\u4e66\u4e2d\u6587\u5c01\u9762\u3002');
    const draft = executableDraft(skill);

    expect(validateImageSkillExecutionPlan(skill, {
      ...draft,
      contextSignature: `${skill.id}@${skill.version - 1}`,
    }, ['asset-1'])).toContain('Skill');
    expect(validateImageSkillExecutionPlan(skill, {
      ...draft,
      promptPlanSignature: 'old-plan',
    }, ['asset-1'])).toContain('\u65e7');
  });

  it('allows every usable prompt returned by the assistant even when the count changes', () => {
    const skill = customSkill('\u53ea\u751f\u6210\u4e00\u5f20\u5b8c\u6574\u5c01\u9762\u3002');
    const draftBase = executableDraft(skill);
    const twoPlanDraft: CanvasImageSkillConfig = {
      ...draftBase,
      promptVariants: [
        ...(draftBase.promptVariants ?? []),
        {
          id: 'plan-2',
          title: '\u7b2c\u4e8c\u5f20',
          prompt: '\u7b2c\u4e8c\u5f20\u5c01\u9762',
          selected: true,
          executionSpec: {
            subjectFacts: ['灰蓝色带手柄吸管杯'],
            preservationRules: ['保持杯体、杯盖、吸管和手柄结构'],
          },
        },
      ],
    };
    const signedDraft = {
      ...twoPlanDraft,
      promptPlanSignature: imageSkillPlanSignature(skill, twoPlanDraft, ['asset-1']),
    };

    expect(validateImageSkillExecutionPlan(skill, signedDraft, ['asset-1'])).toBeUndefined();
  });
});
