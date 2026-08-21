import { describe, expect, it } from 'vitest';
import {
  createLocalImageSkill,
  createLocalImageSkillOverride,
  deleteLocalImageSkill,
  publishLocalImageSkill,
  saveLocalImageSkillDraft,
  setBundledImageSkillHidden,
  unpublishLocalImageSkill,
} from './imageSkillAuthoringStore';
import {
  createDefaultImageSkillConfig,
  findImageSkill,
  IMAGE_SKILLS,
  normalizeCanvasImageSkillConfig,
} from './imageSkillRegistry';

describe('imageSkillAuthoringStore', () => {
  it('keeps draft changes isolated until a new version is published', () => {
    const record = createLocalImageSkill({
      title: '本地测试 Skill',
      description: '用于验证草稿和发布快照互不影响。',
      instruction: '生成可直接用于运营投放的测试图片，并保持参考主体的外观和文字完全一致。',
    });

    expect(findImageSkill(record.id)).toBeUndefined();

    const firstPublication = publishLocalImageSkill(record.id);
    expect(firstPublication?.published?.version).toBe(1);
    expect(findImageSkill(record.id)?.title).toBe('本地测试 Skill');

    saveLocalImageSkillDraft(record.id, {
      ...record.draft,
      title: '本地测试 Skill 第二版',
    });
    expect(findImageSkill(record.id)?.title).toBe('本地测试 Skill');

    const secondPublication = publishLocalImageSkill(record.id);
    expect(secondPublication?.published?.version).toBe(2);
    expect(findImageSkill(record.id)?.title).toBe('本地测试 Skill 第二版');

    expect(unpublishLocalImageSkill(record.id)).toBe(true);
    expect(findImageSkill(record.id)).toBeUndefined();
    expect(deleteLocalImageSkill(record.id)).toBe(true);
  });

  it('preserves system instructions beyond the previous editor limit', () => {
    const longInstruction = `${'instruction-section\n'.repeat(700)}END`;
    const record = createLocalImageSkill({
      title: 'Long instruction Skill',
      instruction: longInstruction,
    });

    expect(record.draft.instruction).toBe(longInstruction);
    expect(publishLocalImageSkill(record.id)?.published?.instruction).toBe(longInstruction);
    expect(deleteLocalImageSkill(record.id)).toBe(true);
  });

  it('publishes a bundled override and restores the bundled default', () => {
    const bundled = IMAGE_SKILLS.find((skill) => skill.id === 'prompt-diagnosis');
    expect(bundled).toBeDefined();
    if (!bundled) return;

    const originalTitle = bundled.title;
    const overrideTitle = `${originalTitle} 本地覆盖`;
    const record = createLocalImageSkillOverride(bundled);

    expect(record.id).toBe(bundled.id);
    expect(record.overridesBundled).toBe(true);

    saveLocalImageSkillDraft(record.id, {
      ...record.draft,
      title: overrideTitle,
    });
    expect(findImageSkill(record.id)?.title).toBe(originalTitle);

    const publication = publishLocalImageSkill(record.id);
    expect(publication?.published?.version).toBeGreaterThan(bundled.version);
    expect(findImageSkill(record.id)?.title).toBe(overrideTitle);

    expect(deleteLocalImageSkill(record.id)).toBe(true);
    expect(findImageSkill(record.id)?.title).toBe(originalTitle);
  });

  it('does not expose a published local override after its former system id is retired', () => {
    const retiredDefinition = {
      ...IMAGE_SKILLS[0],
      id: 'social-cover',
      kind: 'image-generate' as const,
      title: '小红书强钩子封面',
      instruction: '这是本地发布后必须执行的完整封面规则。',
      defaultOutput: 'image' as const,
      defaultCount: 1,
    };
    const record = createLocalImageSkillOverride(retiredDefinition);
    const publication = publishLocalImageSkill(record.id);

    expect(publication?.published?.version).toBeDefined();
    expect(findImageSkill(record.id)).toBeUndefined();
    expect(createDefaultImageSkillConfig(record.id, '生成封面')).toMatchObject({
      skillId: 'prompt-diagnosis',
      brief: '生成封面',
    });
    expect(normalizeCanvasImageSkillConfig({
      skillId: record.id,
      skillVersion: publication?.published?.version,
      platform: 'xiaohongshu',
      stylePreset: 'none',
      brief: '生成封面',
    })?.skillId).toBe('prompt-diagnosis');

    expect(deleteLocalImageSkill(record.id)).toBe(true);
    expect(findImageSkill(record.id)).toBeUndefined();
  });

  it('hides a bundled Skill from operations without deleting its system definition', () => {
    const bundled = IMAGE_SKILLS.find((skill) => skill.id === 'prompt-diagnosis');
    expect(bundled).toBeDefined();
    if (!bundled) return;

    expect(setBundledImageSkillHidden(bundled, true)).toBe(true);
    expect(findImageSkill(bundled.id)).toBeUndefined();

    expect(setBundledImageSkillHidden(bundled, false)).toBe(true);
    expect(findImageSkill(bundled.id)?.title).toBe(bundled.title);
  });

  it('preserves a packaged Skill plan-selection policy across publishing', () => {
    const record = createLocalImageSkill({
      title: '多方案投放 Skill',
      planPolicy: {
        selectionMode: 'multiple',
        defaultSelection: 'all',
        maxSelections: 3,
      },
    });

    const publication = publishLocalImageSkill(record.id);
    expect(publication?.published?.planPolicy).toEqual({
      selectionMode: 'multiple',
      defaultSelection: 'all',
      maxSelections: 3,
    });

    expect(deleteLocalImageSkill(record.id)).toBe(true);
  });

  it('preserves the assistant execution policy across local publishing', () => {
    const record = createLocalImageSkill({
      title: '单张完整封面 Skill',
      assistantPolicy: {
        visionRequired: true,
        acceptedImageRoles: ['product', 'style'],
        requiredFacts: ['产品卖点', '封面标题'],
        clarificationStrategy: 'ask-if-missing',
        solutionCount: 1,
        hidePromptFromOperator: true,
      },
    });

    expect(publishLocalImageSkill(record.id)?.published?.assistantPolicy).toEqual({
      visionRequired: true,
      acceptedImageRoles: ['product', 'style'],
      requiredFacts: ['产品卖点', '封面标题'],
      clarificationStrategy: 'ask-if-missing',
      solutionCount: 1,
      hidePromptFromOperator: true,
    });
    expect(deleteLocalImageSkill(record.id)).toBe(true);
  });

  it('migrates an older imported finished-cover Skill away from generic defaults', () => {
    const record = createLocalImageSkill({
      title: 'cover-anchor-system',
      instruction: 'Unless requested otherwise, generate a complete finished cover. 小红书默认 3:4。',
      defaultStylePreset: 'minimal-studio',
      defaultAspectRatio: '1:1',
    });

    expect(record.draft).toMatchObject({
      defaultStylePreset: 'none',
      defaultAspectRatio: '3:4',
      planPolicy: { selectionMode: 'single', maxSelections: 1 },
      outputPolicy: {
        mode: 'alternatives',
        unitLabel: '张',
        countMode: 'fixed',
        defaultCount: 1,
        maxCount: 1,
      },
      assistantPolicy: { solutionCount: 1 },
    });
    expect(deleteLocalImageSkill(record.id)).toBe(true);
  });

  it('preserves automatic aspect ratio in draft and published Skill snapshots', () => {
    const record = createLocalImageSkill({
      title: '自动画幅 Skill',
      defaultAspectRatio: 'auto',
    });

    expect(record.draft.defaultAspectRatio).toBe('auto');
    expect(publishLocalImageSkill(record.id)?.published?.defaultAspectRatio).toBe('auto');
    expect(deleteLocalImageSkill(record.id)).toBe(true);
  });

  it('preserves 2:3 aspect ratio in draft and published Skill snapshots', () => {
    const record = createLocalImageSkill({
      title: '2:3 portrait Skill',
      defaultAspectRatio: '2:3',
    });

    expect(record.draft.defaultAspectRatio).toBe('2:3');
    expect(publishLocalImageSkill(record.id)?.published?.defaultAspectRatio).toBe('2:3');
    expect(deleteLocalImageSkill(record.id)).toBe(true);
  });

  it('keeps cover asset references in the draft and published Skill snapshots', () => {
    const record = createLocalImageSkill({
      title: 'Cover asset Skill',
      coverAssetId: 'skill-cover-initial',
    });

    expect(record.draft.coverAssetId).toBe('skill-cover-initial');
    expect(publishLocalImageSkill(record.id)?.published?.coverAssetId).toBe('skill-cover-initial');

    saveLocalImageSkillDraft(record.id, {
      ...record.draft,
      coverAssetId: 'skill-cover-replacement',
    });
    expect(findImageSkill(record.id)?.coverAssetId).toBe('skill-cover-initial');

    expect(publishLocalImageSkill(record.id)?.published?.coverAssetId).toBe('skill-cover-replacement');
    expect(deleteLocalImageSkill(record.id)).toBe(true);
  });

  it('compiles numbered Skill instructions into a fixed ten-screen output contract', () => {
    const record = createLocalImageSkill({
      title: '十屏跨境电商 Skill',
      instruction: Array.from({ length: 10 }, (_, index) => (
        `第${index + 1}屏 | 页面 ${index + 1}\n提示词：生成页面 ${index + 1}`
      )).join('\n\n'),
      outputPolicy: {
        mode: 'sequence',
        unitLabel: '屏',
        countMode: 'fixed',
        defaultCount: 2,
      },
    });

    expect(record.draft.outputPolicy).toEqual({
      mode: 'sequence',
      unitLabel: '屏',
      countMode: 'fixed',
      countOrigin: 'inferred',
      defaultCount: 10,
      maxCount: 10,
    });
    expect(deleteLocalImageSkill(record.id)).toBe(true);
  });
});
