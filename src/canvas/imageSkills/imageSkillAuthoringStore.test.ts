import { describe, expect, it } from 'vitest';
import {
  createLocalImageSkill,
  createLocalImageSkillOverride,
  deleteLocalImageSkill,
  publishLocalImageSkill,
  saveLocalImageSkillDraft,
  unpublishLocalImageSkill,
} from './imageSkillAuthoringStore';
import { findImageSkill, IMAGE_SKILLS } from './imageSkillRegistry';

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
    const bundled = IMAGE_SKILLS.find((skill) => skill.id === 'product-scene');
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
});
