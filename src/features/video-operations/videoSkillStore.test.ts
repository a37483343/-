import { describe, expect, it } from 'vitest';

import { getPublishedVideoSkills } from './videoSkillStore';

describe('videoSkillStore', () => {
  it('keeps the published skill snapshot stable between store updates', () => {
    const firstSnapshot = getPublishedVideoSkills();

    expect(getPublishedVideoSkills()).toBe(firstSnapshot);
    expect(firstSnapshot.length).toBeGreaterThan(0);
  });
});
