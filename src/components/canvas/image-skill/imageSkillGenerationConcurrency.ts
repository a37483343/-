export const IMAGE_SKILL_GENERATION_CONCURRENCY_OPTIONS = [1, 2, 3, 4] as const;

export function normalizeImageSkillGenerationConcurrency(value?: number) {
  const roundedValue = Math.round(value ?? 2);
  return Number.isFinite(roundedValue)
    ? Math.min(4, Math.max(1, roundedValue))
    : 2;
}
