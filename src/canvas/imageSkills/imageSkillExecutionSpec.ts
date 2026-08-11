import type {
  CanvasImageSkillExecutionSpec,
  CanvasImageSkillPromptVariant,
} from '../../types';

export const REFERENCE_PRODUCT_IDENTITY_RULE = [
  'The attached reference image is the sole product identity source.',
  'Unless the active Skill explicitly requires a transformation, keep the same product category, silhouette, structure, components, colors, materials, and visible details.',
  'Never replace it with a product, brand, subject, or example mentioned in the Skill source.',
].join(' ');

function plannerText(value: unknown, limit = 600) {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, limit) : undefined;
}

function plannerTextList(value: unknown, limit = 12) {
  return Array.isArray(value)
    ? Array.from(new Set(value
      .filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
      .map((item) => item.trim().slice(0, 300))))
      .slice(0, limit)
    : undefined;
}

export function normalizeImageSkillExecutionSpec(value: unknown): CanvasImageSkillExecutionSpec | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const source = value as Record<string, unknown>;
  const spec: CanvasImageSkillExecutionSpec = {
    subjectFacts: plannerTextList(source.subjectFacts),
    audience: plannerText(source.audience),
    sellingPoint: plannerText(source.sellingPoint),
    headline: plannerText(source.headline, 160),
    subtitle: plannerText(source.subtitle, 240),
    badge: plannerText(source.badge, 120),
    composition: plannerText(source.composition),
    colorStrategy: plannerText(source.colorStrategy),
    preservationRules: plannerTextList(source.preservationRules),
    negativeConstraints: plannerTextList(source.negativeConstraints),
  };
  return Object.values(spec).some((item) => Array.isArray(item) ? item.length > 0 : Boolean(item))
    ? spec
    : undefined;
}

export function compileImageSkillExecutionSpec(spec: CanvasImageSkillExecutionSpec) {
  return [
    spec.subjectFacts?.length ? `Visible subject facts:\n- ${spec.subjectFacts.join('\n- ')}` : '',
    spec.audience ? `Target audience: ${spec.audience}` : '',
    spec.sellingPoint ? `Primary selling point: ${spec.sellingPoint}` : '',
    spec.headline ? `Exact headline text: "${spec.headline}"` : '',
    spec.subtitle ? `Exact subtitle text: "${spec.subtitle}"` : '',
    spec.badge ? `Exact badge text: "${spec.badge}"` : '',
    spec.composition ? `Composition: ${spec.composition}` : '',
    spec.colorStrategy ? `Color strategy: ${spec.colorStrategy}` : '',
    spec.preservationRules?.length ? `Preservation rules:\n- ${spec.preservationRules.join('\n- ')}` : '',
    spec.negativeConstraints?.length ? `Negative constraints:\n- ${spec.negativeConstraints.join('\n- ')}` : '',
  ].filter(Boolean).join('\n');
}

export function compileImageSkillIdentityGuardrails(spec: CanvasImageSkillExecutionSpec) {
  return compileImageSkillExecutionSpec({
    subjectFacts: spec.subjectFacts,
    preservationRules: spec.preservationRules,
    negativeConstraints: spec.negativeConstraints,
  });
}

function normalizedReferenceFindings(findings: string[]) {
  return plannerTextList(findings, 12) ?? [];
}

export function imageSkillVariantsMatchReferenceFindings(
  variants: CanvasImageSkillPromptVariant[],
  findings: string[],
) {
  const expected = normalizedReferenceFindings(findings);
  if (!expected.length || !variants.length) return false;
  return variants.every((variant) => {
    const actual = new Set(variant.executionSpec?.subjectFacts ?? []);
    return Boolean(variant.executionSpec) && expected.every((finding) => actual.has(finding));
  });
}

export function anchorImageSkillVariantsToReference(
  variants: CanvasImageSkillPromptVariant[],
  findings: string[],
) {
  const subjectFacts = normalizedReferenceFindings(findings);
  if (!subjectFacts.length) return variants;
  return variants.map((variant) => {
    const executionSpec: CanvasImageSkillExecutionSpec = {
      ...variant.executionSpec,
      subjectFacts,
      preservationRules: [REFERENCE_PRODUCT_IDENTITY_RULE],
    };
    return {
      ...variant,
      executionSpec,
    };
  });
}
