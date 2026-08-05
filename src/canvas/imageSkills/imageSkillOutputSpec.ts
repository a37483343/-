import type {
  CanvasImageSkillConfig,
  CanvasImageSkillCountSource,
  CanvasImageSkillOutputMode,
  CanvasImageSkillOutputSpec,
} from '../../types';
import type { ImageSkillDefinition } from './imageSkillRegistry';

export const MAX_IMAGE_SKILL_PLAN_COUNT = 30;

const SEQUENCE_UNIT_PATTERN = /(\d{1,3})\s*(?:个\s*)?(屏|页面|页|镜头|分镜|帧|张)|(?:screens?|pages?|slides?|shots?)\s*[:：x*]?\s*(\d{1,3})|(\d{1,3})\s*(screens?|pages?|slides?|shots?)/i;

function normalizedPlanCount(value: unknown) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return undefined;
  return Math.min(MAX_IMAGE_SKILL_PLAN_COUNT, Math.max(1, Math.round(numeric)));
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
  const match = text.match(SEQUENCE_UNIT_PATTERN);
  if (!match) return undefined;
  const count = normalizedPlanCount(match[1] ?? match[3] ?? match[4]);
  if (!count) return undefined;
  const rawUnit = match[2] ?? match[5] ?? '';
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
    mode: 'sequence' as const,
    unitLabel,
    count,
    countSource,
  };
}

export function resolveImageSkillOutputSpec(
  skill: ImageSkillDefinition,
  draft: CanvasImageSkillConfig,
  currentRequest = '',
): CanvasImageSkillOutputSpec {
  const manualCount = normalizedPlanCount(draft.desiredPromptCount);
  if (draft.desiredPromptCountMode === 'manual' && manualCount) {
    return {
      mode: draft.outputSpec?.mode ?? 'alternatives',
      unitLabel: normalizedUnitLabel(draft.outputSpec?.unitLabel, draft.outputSpec?.mode ?? 'alternatives'),
      count: manualCount,
      countSource: 'manual',
    };
  }

  const requestSpec = findSequenceSpec(currentRequest, 'user');
  if (requestSpec) return requestSpec;
  const briefSpec = findSequenceSpec(draft.brief, 'user');
  if (briefSpec) return briefSpec;
  const storedSpec = normalizeImageSkillOutputSpec(draft.outputSpec);
  if (storedSpec && storedSpec.countSource !== 'default') return storedSpec;
  const outputPolicy = skill.outputPolicy;
  const policyCount = normalizedPlanCount(outputPolicy?.defaultCount);
  if (outputPolicy && outputPolicy.mode !== 'auto' && policyCount) {
    return {
      mode: outputPolicy.mode,
      unitLabel: normalizedUnitLabel(outputPolicy.unitLabel, outputPolicy.mode),
      count: policyCount,
      countSource: 'skill',
    };
  }
  const skillSpec = findSequenceSpec(
    [skill.title, skill.shortTitle, skill.description, skill.instruction].join('\n'),
    'skill',
  );
  if (skillSpec) return skillSpec;

  if (outputPolicy && policyCount) {
    return {
      mode: outputPolicy.mode === 'sequence' ? 'sequence' : 'alternatives',
      unitLabel: normalizedUnitLabel(outputPolicy.unitLabel, outputPolicy.mode === 'sequence' ? 'sequence' : 'alternatives'),
      count: policyCount,
      countSource: outputPolicy.countMode === 'fixed' ? 'skill' : 'default',
    };
  }

  return {
    mode: 'alternatives',
    unitLabel: '个',
    count: normalizedPlanCount(skill.assistantPolicy?.solutionCount) ?? 3,
    countSource: 'default',
  };
}
