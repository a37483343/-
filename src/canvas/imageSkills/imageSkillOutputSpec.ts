import type {
  CanvasImageSkillConfig,
  CanvasImageSkillCountSource,
  CanvasImageSkillOutputMode,
  CanvasImageSkillOutputSpec,
} from '../../types';
import type { ImageSkillDefinition } from './imageSkillRegistry';

export const MAX_IMAGE_SKILL_PLAN_COUNT = 30;

const SEQUENCE_UNIT_PATTERN = /(\d{1,3})\s*(?:个\s*)?(屏|页面|页|镜头|分镜|帧|张|组|条|套)|(?:screens?|pages?|slides?|shots?|prompts?|items?|deliverables?)\s*[:：x*]?\s*(\d{1,3})|(\d{1,3})\s*(screens?|pages?|slides?|shots?|prompts?|items?|deliverables?)/i;

function withoutImageModelVersions(text: string) {
  return text.replace(
    /\b(?:chatgpt|gpt)\s*[- ]?image\s*(?:v(?:ersion)?\s*)?\d+(?:\.\d+)?\b/gi,
    'GPT Image model',
  );
}

const CHINESE_DIGITS: Record<string, number> = {
  零: 0,
  〇: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};

const ENGLISH_COUNTS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
};

export function parseImageSkillPlanCount(value: unknown) {
  const text = String(value ?? '').trim().toLocaleLowerCase();
  if (!text) return undefined;
  const numeric = Number(text);
  if (Number.isFinite(numeric)) {
    return Math.min(MAX_IMAGE_SKILL_PLAN_COUNT, Math.max(1, Math.round(numeric)));
  }
  if (ENGLISH_COUNTS[text]) return ENGLISH_COUNTS[text];
  if (/^[零〇一二两三四五六七八九十]+$/.test(text)) {
    const [tensText, onesText] = text.split('十');
    const count = text.includes('十')
      ? (tensText ? CHINESE_DIGITS[tensText] ?? 0 : 1) * 10
        + (onesText ? CHINESE_DIGITS[onesText] ?? 0 : 0)
      : CHINESE_DIGITS[text];
    if (count) return Math.min(MAX_IMAGE_SKILL_PLAN_COUNT, count);
  }
  return undefined;
}

function normalizedPlanCount(value: unknown) {
  return parseImageSkillPlanCount(value);
}

function normalizedUnitLabel(value: unknown, mode: CanvasImageSkillOutputMode) {
  const unit = typeof value === 'string' ? value.trim().slice(0, 8) : '';
  return unit || (mode === 'sequence' ? '屏' : '个');
}

export function normalizeImageSkillOutputSpec(value: unknown): CanvasImageSkillOutputSpec | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const record = value as Record<string, unknown>;
  const mode: CanvasImageSkillOutputMode | undefined = record.mode === 'sequence'
    ? 'sequence'
    : record.mode === 'alternatives'
      ? 'alternatives'
      : undefined;
  const count = normalizedPlanCount(record.count);
  const countSource: CanvasImageSkillCountSource = record.countSource === 'user'
    || record.countSource === 'skill'
    || record.countSource === 'assistant'
    || record.countSource === 'manual'
    || record.countSource === 'default'
    ? record.countSource
    : 'assistant';
  if (!mode || !count) return undefined;
  return {
    mode,
    count,
    countSource,
    unitLabel: normalizedUnitLabel(record.unitLabel, mode),
  };
}

function findSequenceSpec(text: string, countSource: CanvasImageSkillCountSource) {
  const countableText = withoutImageModelVersions(text);
  const numberedSections = Array.from(countableText.matchAll(/\u7b2c\s*([\u96f6\u3007\u4e00\u4e8c\u4e24\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341\d]{1,4})\s*(\u5c4f|\u9875\u9762|\u9875|\u955c\u5934|\u5206\u955c|\u5e27|\u5f20|\u7ec4|\u6761|\u5957)/g));
  if (numberedSections.length > 1) {
    const count = normalizedPlanCount(Math.max(...numberedSections.map((section) => parseImageSkillPlanCount(section[1]) ?? 0)));
    if (count) {
      const rawUnit = numberedSections[numberedSections.length - 1][2] ?? '';
      const unitLabel = /\u955c\u5934|\u5206\u955c/i.test(rawUnit)
        ? '镜头'
        : /\u9875\u9762|\u9875/i.test(rawUnit)
          ? '页'
          : /\u5e27/i.test(rawUnit)
            ? '帧'
            : /\u5f20/i.test(rawUnit)
              ? '张'
              : '屏';
      return { mode: 'sequence' as const, unitLabel, count, countSource };
    }
  }
  const match = countableText.match(SEQUENCE_UNIT_PATTERN);
  const localizedMatch = countableText.match(/(?<!\u6bcf)([\u96f6\u3007\u4e00\u4e8c\u4e24\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341]+)\s*(?:\u4e2a\s*)?(\u5c4f|\u9875\u9762|\u9875|\u955c\u5934|\u5206\u955c|\u5e27|\u5f20|\u7ec4|\u6761|\u5957)/)
    ?? countableText.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty)\s+(screens?|pages?|slides?|shots?|prompts?|items?|deliverables?)\b/i);
  const deliverableMatch = countableText.match(/(\d{1,3}|[\u96f6\u3007\u4e00\u4e8c\u4e24\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341]+)\s*(?:\u4e2a|\u7ec4|\u6761|\u5957)?\s*(?:\u751f\u56fe)?(?:\u63d0\u793a\u8bcd|\u65b9\u6848|\u4e3b\u56fe|\u8be6\u60c5\u56fe)/)
    ?? countableText.match(/\b(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty)\s+(?:square\s+)?(?:image[- ]generation\s+)?(?:prompt(?:\s+paragraph)?s?|images?|deliverables?|items?)\b/i);
  const singleDeliverableMatch = countableText.match(/(?:\u751f\u6210|\u8f93\u51fa|\u521b\u5efa|\u5236\u4f5c|\u4ea4\u4ed8)[^\n\r]{0,24}\u4e00\s*(?:\u5f20|\u4e2a|\u5957|\u7ec4|\u6761)?\s*(?:\u5b8c\u6574)?(?:\u6210\u54c1)?(?:\u5c01\u9762|\u4e3b\u56fe|\u6d77\u62a5|\u56fe\u7247|\u6548\u679c\u56fe|\u65b9\u6848)/)
    ?? countableText.match(/\b(?:generate|create|produce|deliver|output)\s+(?:a|one)\s+(?:complete\s+|finished\s+)*(?:cover|image|poster|visual|deliverable)\b/i);
  if (!match && !localizedMatch && !deliverableMatch && !singleDeliverableMatch) return undefined;
  const count = normalizedPlanCount(
    match?.[1]
      ?? match?.[3]
      ?? match?.[4]
      ?? localizedMatch?.[1]
      ?? deliverableMatch?.[1]
      ?? (singleDeliverableMatch ? 1 : undefined),
  );
  if (!count) return undefined;
  const rawUnit = match?.[2]
    ?? match?.[5]
    ?? localizedMatch?.[2]
    ?? (singleDeliverableMatch ? '张' : '屏');
  const unitLabel = /shot|镜头|分镜/i.test(rawUnit)
    ? '镜头'
    : /page|slide|页面|页/i.test(rawUnit)
      ? '页'
      : /frame|帧/i.test(rawUnit)
        ? '帧'
        : /张/i.test(rawUnit)
          ? '张'
          : '屏';
  return {
    mode: count > 1 ? 'sequence' as const : 'alternatives' as const,
    unitLabel,
    count,
    countSource,
  };
}

export function inferImageSkillSequenceSpec(
  text: string,
  countSource: CanvasImageSkillCountSource = 'skill',
) {
  return findSequenceSpec(text, countSource);
}

export function resolveImageSkillOutputSpec(
  skill: ImageSkillDefinition,
  draft: CanvasImageSkillConfig,
  currentRequest = '',
): CanvasImageSkillOutputSpec {
  const requestSpec = findSequenceSpec(currentRequest, 'user');
  if (requestSpec) return requestSpec;
  const briefSpec = findSequenceSpec(draft.brief, 'user');
  if (briefSpec) return briefSpec;
  const skillSpec = findSequenceSpec(
    [skill.title, skill.shortTitle, skill.description, skill.instruction].join('\n'),
    'skill',
  );
  if (skillSpec) return skillSpec;

  const storedSpec = normalizeImageSkillOutputSpec(draft.outputSpec);
  const outputPolicy = skill.outputPolicy;
  const policyCount = normalizedPlanCount(outputPolicy?.defaultCount);
  const fixedPolicyIsAuthoritative = Boolean(
    outputPolicy
      && outputPolicy.mode !== 'auto'
      && policyCount
      && outputPolicy.countMode === 'fixed'
      && (outputPolicy.countOrigin === 'explicit'
        || outputPolicy.countOrigin === 'inferred'
        || policyCount > 1),
  );
  const legacyImplicitSinglePolicy = Boolean(
    outputPolicy
      && outputPolicy.countMode === 'fixed'
      && policyCount === 1
      && !outputPolicy.countOrigin,
  );
  if (outputPolicy && policyCount && fixedPolicyIsAuthoritative) {
    const policyMode = outputPolicy.mode === 'sequence' ? 'sequence' : 'alternatives';
    return {
      mode: policyMode,
      unitLabel: normalizedUnitLabel(outputPolicy.unitLabel, policyMode),
      count: policyCount,
      countSource: 'skill',
    };
  }

  const manualCount = normalizedPlanCount(draft.desiredPromptCount);
  if (draft.desiredPromptCountMode === 'manual' && manualCount) {
    return {
      mode: draft.outputSpec?.mode ?? 'alternatives',
      unitLabel: normalizedUnitLabel(draft.outputSpec?.unitLabel, draft.outputSpec?.mode ?? 'alternatives'),
      count: manualCount,
      countSource: 'manual',
    };
  }

  // A model response can incorrectly label its inferred count as "user".
  // Current request/brief text above is the trusted source; an explicit Skill
  // sequence must win over stale persisted assistant metadata.
  if (storedSpec && storedSpec.countSource !== 'default') {
    const staleLegacySkillDefault = legacyImplicitSinglePolicy
      && storedSpec.countSource === 'skill'
      && storedSpec.count === 1;
    if (!staleLegacySkillDefault) return storedSpec;
  }

  if (outputPolicy && policyCount) {
    return {
      mode: outputPolicy.mode === 'sequence' ? 'sequence' : 'alternatives',
      unitLabel: normalizedUnitLabel(outputPolicy.unitLabel, outputPolicy.mode === 'sequence' ? 'sequence' : 'alternatives'),
      count: policyCount,
      countSource: fixedPolicyIsAuthoritative ? 'skill' : 'default',
    };
  }

  return {
    mode: 'alternatives',
    unitLabel: '个',
    count: normalizedPlanCount(skill.assistantPolicy?.solutionCount) ?? 3,
    countSource: 'default',
  };
}

/**
 * Resolves the output contract for replanning an accepted Skill deliverable.
 * Transient assistant commands and stale model counts must not collapse a
 * Skill-defined sequence into one item.
 */
export function resolveImageSkillRefreshOutputSpec(
  skill: ImageSkillDefinition,
  draft: CanvasImageSkillConfig,
) {
  const storedSpec = normalizeImageSkillOutputSpec(draft.outputSpec);
  const preservedStoredSpec = storedSpec
    && (storedSpec.countSource === 'user' || storedSpec.countSource === 'manual')
    ? storedSpec
    : undefined;
  return resolveImageSkillOutputSpec(skill, {
    ...draft,
    brief: '',
    outputSpec: preservedStoredSpec,
  });
}
