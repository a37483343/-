import type { CanvasImageSkillConfig, CanvasImageSkillExecutionSpec } from '../../types';
import {
  FREE_GENERATE_IMAGE_SKILL,
  IMAGE_SKILL_PLATFORMS,
  imageSkillContextSignature,
  type ImageSkillDefinition,
} from './imageSkillRegistry';
import { compileImageSkillIdentityGuardrails } from './imageSkillExecutionSpec';

const EXECUTION_CONTRACT_VERSION = 4;

const PLATFORM_MARKERS = [
  { label: 'Amazon', pattern: /\bamazon\b|\u4e9a\u9a6c\u900a/i },
  { label: '\u5c0f\u7ea2\u4e66', pattern: /\u5c0f\u7ea2\u4e66|xiaohongshu|rednote/i },
  { label: 'TikTok Shop', pattern: /\btiktok\s*shop\b/i },
  { label: 'Shopify', pattern: /\bshopify\b/i },
  { label: 'Shopee', pattern: /\bshopee\b/i },
  { label: '\u6dd8\u5b9d/\u5929\u732b', pattern: /\u6dd8\u5b9d|\u5929\u732b|\btmall\b/i },
  { label: '\u4eac\u4e1c', pattern: /\u4eac\u4e1c|\bjd(?:\.com)?\b/i },
  { label: '\u5fae\u4fe1\u516c\u4f17\u53f7', pattern: /\u5fae\u4fe1\u516c\u4f17\u53f7|wechat\s*(?:official\s*)?(?:account|article)/i },
] as const;

function normalizedStrings(values: Array<string | undefined>) {
  return Array.from(new Set(values.map((value) => value?.trim()).filter(Boolean) as string[]));
}

function stableHash(value: string) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Identifies the exact Skill/input contract that produced the current plans.
 * The Skill instruction is included so an edited local Skill invalidates old
 * plans even when its author forgot to increment the version number.
 */
export function imageSkillPlanSignature(
  skill: ImageSkillDefinition,
  draft: CanvasImageSkillConfig,
  referenceAssetIds: string[] = [],
) {
  const signatureSource = JSON.stringify({
    schema: EXECUTION_CONTRACT_VERSION,
    skill: {
      id: skill.id,
      version: skill.version,
      instruction: skill.instruction.trim(),
    },
    operator: {
      brief: draft.brief.trim(),
      platform: draft.platform,
      quickRequirements: normalizedStrings(draft.quickRequirements ?? []),
      desiredPromptCount: draft.desiredPromptCount,
      desiredPromptCountMode: draft.desiredPromptCountMode,
      outputSpec: draft.outputSpec,
    },
    references: {
      roles: {
        product: draft.referenceSlots?.product?.trim() || '',
        style: draft.referenceSlots?.style?.trim() || '',
        scene: draft.referenceSlots?.scene?.trim() || '',
      },
      assetIds: normalizedStrings(referenceAssetIds),
    },
  });
  return `skill-plan-v${EXECUTION_CONTRACT_VERSION}-${stableHash(signatureSource)}`;
}

function platformContextText(skill: ImageSkillDefinition, draft: CanvasImageSkillConfig) {
  const platform = IMAGE_SKILL_PLATFORMS.find((item) => item.id === draft.platform);
  const briefMatches = PLATFORM_MARKERS.filter(({ pattern }) => pattern.test(draft.brief));
  if (briefMatches.length) return new Set(briefMatches.map(({ label }) => label));

  const selectedPlatformText = [
    platform?.id,
    platform?.label,
    platform?.prompt,
  ].filter(Boolean).join('\n');
  const selectedMatches = PLATFORM_MARKERS.filter(({ pattern }) => pattern.test(selectedPlatformText));
  if (selectedMatches.length) return new Set(selectedMatches.map(({ label }) => label));

  const skillText = [
    skill.title,
    skill.shortTitle,
    skill.description,
    skill.instruction,
  ].filter(Boolean).join('\n');
  return new Set(PLATFORM_MARKERS
    .filter(({ pattern }) => pattern.test(skillText))
    .map(({ label }) => label));
}

/**
 * Rejects stale or cross-platform plans before any image credits are consumed.
 * This is deliberately deterministic: model instructions are guidance, while
 * this validation is the execution boundary.
 */
export function validateImageSkillExecutionPlan(
  skill: ImageSkillDefinition,
  draft: CanvasImageSkillConfig,
  referenceAssetIds: string[] = [],
) {
  if (skill.id === FREE_GENERATE_IMAGE_SKILL.id) return undefined;

  if (
    draft.skillId !== skill.id
    || draft.skillVersion !== skill.version
    || draft.contextSignature !== imageSkillContextSignature(skill)
  ) {
    return '\u5f53\u524d\u4efb\u52a1\u4e0e Skill \u7248\u672c\u4e0d\u4e00\u81f4\uff0c\u5df2\u963b\u6b62\u65e7\u4e0a\u4e0b\u6587\u7ee7\u7eed\u751f\u56fe\u3002\u8bf7\u5148\u6309\u5f53\u524d Skill \u91cd\u65b0\u6574\u7406\u65b9\u6848\u3002';
  }

  if (!draft.promptVariants?.length) {
    return '\u5f53\u524d\u8fd8\u6ca1\u6709\u53ef\u6267\u884c\u7684\u65b9\u6848\uff0c\u8bf7\u5148\u8ba9 AI \u6309\u5f53\u524d Skill \u6574\u7406\u65b9\u6848\u3002';
  }

  const expectedSignature = imageSkillPlanSignature(skill, draft, referenceAssetIds);
  if (draft.promptPlanSignature !== expectedSignature) {
    return '\u5f53\u524d\u65b9\u6848\u6765\u81ea\u65e7\u9700\u6c42\u3001\u65e7\u7d20\u6750\u6216\u65e7 Skill\uff0c\u5df2\u963b\u6b62\u6267\u884c\u3002\u8bf7\u91cd\u65b0\u6574\u7406\u65b9\u6848\u3002';
  }

  if (referenceAssetIds.length && draft.promptVariants.some((variant) => (
    !variant.executionSpec?.subjectFacts?.length
    || !variant.executionSpec.preservationRules?.length
  ))) {
    return '当前参考图方案缺少结构化产品身份或保真约束，已阻止生成。请重新识别产品并整理全部页面方案。';
  }

  const allowedPlatforms = platformContextText(skill, draft);
  const planText = draft.promptVariants.map((variant) => [
    variant.title,
    variant.description,
    variant.prompt,
  ].filter(Boolean).join('\n')).join('\n');
  const unexpectedPlatform = PLATFORM_MARKERS.find(({ label, pattern }) => (
    pattern.test(planText)
    && !allowedPlatforms.has(label)
  ));
  if (unexpectedPlatform) {
    return `\u65b9\u6848\u4e2d\u51fa\u73b0\u4e86\u5f53\u524d Skill \u548c\u9700\u6c42\u90fd\u672a\u58f0\u660e\u7684\u5e73\u53f0\u201c${unexpectedPlatform.label}\u201d\uff0c\u5df2\u5224\u5b9a\u4e3a\u4e0a\u4e0b\u6587\u6c61\u67d3\u3002\u8bf7\u91cd\u65b0\u6574\u7406\u65b9\u6848\u3002`;
  }

  return undefined;
}

/**
 * Builds the final image-model request. The full active Skill is intentionally
 * repeated here: a planning model may structure the work, but it is never
 * allowed to replace or silently weaken the Skill contract.
 */
export function buildImageSkillExecutionPrompt(
  skill: ImageSkillDefinition,
  draft: CanvasImageSkillConfig,
  planPrompt: string,
  referenceCount = 0,
  executionSpec?: CanvasImageSkillExecutionSpec,
) {
  const platform = IMAGE_SKILL_PLATFORMS.find((item) => item.id === draft.platform);
  const requirements = normalizedStrings(draft.quickRequirements ?? []);
  const hasReferences = referenceCount > 0 || Boolean(
    draft.referenceSlots?.product || draft.referenceSlots?.style || draft.referenceSlots?.scene,
  );
  const identityGuardrails = executionSpec
    ? compileImageSkillIdentityGuardrails(executionSpec)
    : '';

  return [
    '[EXECUTION PRIORITY]',
    'The active Skill below is the sole task and creative authority. Execute it faithfully without adding, removing, improving, or reinterpreting its requirements.',
    hasReferences
      ? 'Unless the active Skill explicitly requires a transformation, render the attached reference product rather than a product described by any template or example.'
      : '',
    hasReferences
      ? 'Never infer product identity, brand, copy, specifications, or subject matter from Skill examples. Examples teach method only.'
      : '',
    '',
    `[ACTIVE SKILL — VERBATIM | ${skill.title} v${skill.version}]`,
    skill.instruction.trim(),
    '[END ACTIVE SKILL]',
    '',
    '[OPERATOR REQUEST]',
    draft.brief.trim() || '(No additional operator request.)',
    '',
    '[CURRENT PAGE PROMPT — EXECUTE ONLY AS AN APPLICATION OF THE ACTIVE SKILL]',
    planPrompt.trim(),
    '',
    identityGuardrails ? '[HIDDEN PRODUCT IDENTITY AND SAFETY GUARDRAILS]' : '',
    identityGuardrails,
    '',
    '[SUPPLEMENTAL WORKBENCH CONTEXT — USE ONLY WHEN IT DOES NOT CONFLICT WITH THE SKILL]',
    platform?.prompt ? `Platform: ${platform.label}. ${platform.prompt}` : '',
    requirements.length ? `Additional confirmed constraints: ${requirements.join('；')}` : '',
    hasReferences
      ? 'REFERENCE PRODUCT IDENTITY: The attached product reference is the sole subject identity source. Keep its product category, silhouette, structure, components, colors, materials, and visible details. Never substitute a sample product from a template or Skill example.'
      : '',
    '',
    '[FINAL CHECK]',
    'Before rendering, verify that every active-Skill and current-page requirement is represented and that nothing outside them has been added.',
    hasReferences
      ? 'Unless the active Skill explicitly requires a transformation, verify that the output depicts the same product as the attached product reference. Do not introduce a sample product, fixed category template, or unstated brand.'
      : '',
  ].filter((line) => line !== '').join('\n');
}
