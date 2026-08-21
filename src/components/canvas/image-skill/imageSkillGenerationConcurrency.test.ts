import { describe, expect, it } from 'vitest';
import {
  IMAGE_SKILL_GENERATION_CONCURRENCY_OPTIONS,
  normalizeImageSkillGenerationConcurrency,
} from './imageSkillGenerationConcurrency';

describe('image skill generation concurrency', () => {
  it('offers the fixed 1-4 range', () => {
    expect(IMAGE_SKILL_GENERATION_CONCURRENCY_OPTIONS).toEqual([1, 2, 3, 4]);
  });

  it('normalizes saved and user-provided values into the supported range', () => {
    expect(normalizeImageSkillGenerationConcurrency(undefined)).toBe(2);
    expect(normalizeImageSkillGenerationConcurrency(0)).toBe(1);
    expect(normalizeImageSkillGenerationConcurrency(3.6)).toBe(4);
    expect(normalizeImageSkillGenerationConcurrency(10)).toBe(4);
    expect(normalizeImageSkillGenerationConcurrency(Number.NaN)).toBe(2);
  });
});
