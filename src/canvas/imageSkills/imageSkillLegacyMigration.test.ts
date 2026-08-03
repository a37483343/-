import { describe, expect, it } from 'vitest';
import {
  imageSkillBriefMigrationNotice,
  migrateLegacyImageSkillBrief,
} from './imageSkillLegacyMigration';

describe('imageSkillLegacyMigration', () => {
  it('converts legacy JSON into a readable brief', () => {
    const migration = migrateLegacyImageSkillBrief(JSON.stringify({
      asset_name: 'R-17 临时基地维修区',
      asset_category: '场景资产',
      style: '电影级写实科幻工业风',
      lighting: '冷白顶光',
    }));

    expect(migration.parsedLegacyJson).toBe(true);
    expect(migration.brief).toContain('素材：R-17 临时基地维修区');
    expect(migration.brief).toContain('风格：电影级写实科幻工业风');
    expect(imageSkillBriefMigrationNotice(migration)).toContain('旧版结构化需求');
  });

  it('keeps normal briefs unchanged', () => {
    const migration = migrateLegacyImageSkillBrief('一位宇航员在月球表面行走');
    expect(migration).toEqual({
      brief: '一位宇航员在月球表面行走',
      changed: false,
      parsedLegacyJson: false,
      truncated: false,
    });
  });

  it('clamps oversized legacy text without losing the original node prompt', () => {
    const migration = migrateLegacyImageSkillBrief('A'.repeat(1200));
    expect(migration.brief).toHaveLength(1000);
    expect(migration.brief.endsWith('…')).toBe(true);
    expect(migration.truncated).toBe(true);
  });
});
