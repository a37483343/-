import { describe, expect, it } from 'vitest';
import {
  createLocalImageSkill,
  deleteLocalImageSkill,
  publishLocalImageSkill,
  saveLocalImageSkillDraft,
  unpublishLocalImageSkill,
} from './imageSkillAuthoringStore';
import { findImageSkill } from './imageSkillRegistry';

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
});
