import type {
  CanvasImageSkillConfig,
  CanvasImageSkillOutputSpec,
  CanvasImageSkillPromptVariant,
} from '../../types';
import {
  IMAGE_SKILL_PLATFORMS,
  IMAGE_SKILL_STYLES,
  compileImageSkillPrompt,
  type ImageSkillDefinition,
} from './imageSkillRegistry';
import {
  MAX_IMAGE_SKILL_PLAN_COUNT,
  normalizeImageSkillOutputSpec,
  parseImageSkillPlanCount,
  resolveImageSkillOutputSpec,
} from './imageSkillOutputSpec';

const VARIANT_DIRECTIONS = [
  {
    title: '稳妥转化',
    description: '主体清晰，优先保证商品识别与运营可用性',
    instruction: '采用稳妥、清晰、易转化的商业构图，优先保证主体识别和信息层级。',
  },
  {
    title: '氛围质感',
    description: '加强光影、材质与场景氛围',
    instruction: '强化光影、空间层次和材质质感，让画面更有氛围但不牺牲主体准确性。',
  },
  {
    title: '创意突破',
    description: '在保留核心约束下尝试更鲜明的视觉方向',
    instruction: '在严格保留主体和业务约束的前提下，采用更鲜明、有记忆点的镜头与构图。',
  },
  {
    title: '\u6784\u56fe\u7559\u767d',
    description: '\u4f18\u5148\u7559\u51fa\u6587\u6848\u4e0e\u4ea7\u54c1\u547c\u5438\u533a',
    instruction: '\u5f3a\u8c03\u4e3b\u4f53\u4e0e\u4fe1\u606f\u5c42\u7ea7\uff0c\u9884\u7559\u6e05\u6670\u7684\u6587\u6848\u6216\u7559\u767d\u533a\u57df\u3002',
  },
  {
    title: '\u6e05\u6668\u8f7b\u900f',
    description: '\u4f7f\u7528\u81ea\u7136\u5149\u4e0e\u6d45\u8272\u6c1b\u56f4',
    instruction: '\u91c7\u7528\u67d4\u548c\u81ea\u7136\u5149\uff0c\u63d0\u5347\u6e05\u900f\u5ea6\u4e0e\u8f7b\u76c8\u611f\u3002',
  },
  {
    title: '\u591c\u666f\u8d28\u611f',
    description: '\u5f3a\u5316\u6697\u90e8\u5c42\u6b21\u4e0e\u5c40\u90e8\u5149\u6e90',
    instruction: '\u4f7f\u7528\u591c\u666f\u5149\u5f71\u4e0e\u5c40\u90e8\u8f6e\u5ed3\u5149\uff0c\u4f46\u4e0d\u6539\u53d8\u4ea7\u54c1\u8fa8\u8bc6\u5ea6\u3002',
  },
  {
    title: '\u9ad8\u7aef\u8d28\u611f',
    description: '\u5f3a\u8c03\u7cbe\u81f4\u6750\u8d28\u4e0e\u54c1\u724c\u6c14\u8d28',
    instruction: '\u91c7\u7528\u7cbe\u81f4\u6750\u8d28\u3001\u514b\u5236\u8272\u5f69\u4e0e\u7cbe\u51c6\u6444\u5f71\u6784\u56fe\u3002',
  },
  {
    title: '\u573a\u666f\u53d9\u4e8b',
    description: '\u8ba9\u753b\u9762\u81ea\u5e26\u4f7f\u7528\u60c5\u5883\u4e0e\u8bb0\u5fc6\u70b9',
    instruction: '\u901a\u8fc7\u73af\u5883\u3001\u9053\u5177\u548c\u89c6\u7ebf\u6784\u5efa\u7b80\u6d01\u7684\u573a\u666f\u53d9\u4e8b\u3002',
  },
  {
    title: '\u52a8\u6001\u89c6\u89c9',
    description: '\u6a21\u62df\u5b9e\u9645\u955c\u5934\u4e0e\u8fd0\u52a8\u611f',
    instruction: '\u91c7\u7528\u66f4\u6709\u52a8\u52bf\u7684\u89c6\u89d2\u3001\u659c\u7ebf\u6784\u56fe\u4e0e\u7a7a\u95f4\u6df1\u5ea6\u3002',
  },
  {
    title: '\u8272\u5f69\u7f16\u6392',
    description: '\u7528\u4e3b\u8272\u4e0e\u8f85\u52a9\u8272\u5f62\u6210\u8bb0\u5fc6\u70b9',
    instruction: '\u56f4\u7ed5\u4ea7\u54c1\u4e3b\u8272\u8bbe\u8ba1\u7edf\u4e00\u8272\u5f69\u5c42\u6b21\uff0c\u63d0\u9ad8\u7f29\u7565\u56fe\u8bc6\u522b\u5ea6\u3002',
  },
] as const;

function extractJsonObject(content: string) {
  const fenced = content.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]?.trim();
  const source = fenced || content.trim();
  const start = source.indexOf('{');
  const end = source.lastIndexOf('}');
  return start >= 0 && end > start ? source.slice(start, end + 1) : source;
}

export function createFallbackPromptVariants(
  draft: CanvasImageSkillConfig,
  fallbackPrompt = '',
): CanvasImageSkillPromptVariant[] {
  const basePrompt = compileImageSkillPrompt(draft, fallbackPrompt);
  const timestamp = Date.now();
  return VARIANT_DIRECTIONS.map((direction, index) => ({
    id: `prompt-variant-${timestamp}-${index + 1}`,
    title: direction.title,
    description: direction.description,
    prompt: `${basePrompt}\n视觉方向：${direction.instruction}`,
    selected: true,
  }));
}

const SKILL_SEQUENCE_HEADING_PATTERN = /^\s*(?:#{1,6}\s*|[-*+]\s*)?第\s*([零〇一二两三四五六七八九十\d]{1,4})\s*(屏|页面|页|镜头|分镜|帧|张|组|条|套)\s*(?:[|｜:：]\s*)?([^\r\n]*)/gm;

function createNumberedSkillSequenceVariants(
  skill: ImageSkillDefinition,
  draft: CanvasImageSkillConfig,
) {
  const matches = Array.from(skill.instruction.matchAll(SKILL_SEQUENCE_HEADING_PATTERN));
  if (matches.length < 2) return [];

  const platform = IMAGE_SKILL_PLATFORMS.find((item) => item.id === draft.platform);
  const style = IMAGE_SKILL_STYLES.find((item) => item.id === draft.stylePreset);
  const timestamp = Date.now();

  return matches.flatMap((match, index) => {
    const itemNumber = parseImageSkillPlanCount(match[1]);
    if (!itemNumber) return [];
    const unit = match[2] || '屏';
    const heading = (match[3] || '').trim().replace(/^[|｜:：]\s*/, '');
    const bodyStart = (match.index ?? 0) + match[0].length;
    const bodyEnd = matches[index + 1]?.index ?? skill.instruction.length;
    const body = skill.instruction.slice(bodyStart, bodyEnd).trim();
    const title = `第${itemNumber}${unit}${heading ? ` | ${heading}` : ''}`;
    const prompt = [
      `[运营生图技能：${skill.title} v${draft.skillVersion}]`,
      `当前只执行：${title}`,
      body,
      draft.brief.trim() ? `本次业务要求：${draft.brief.trim()}` : '',
      platform?.prompt ? `投放要求：${platform.prompt}` : '',
      style?.prompt ? `视觉风格：${style.prompt}` : '',
      draft.quickRequirements?.length ? `补充约束：${draft.quickRequirements.join('；')}。` : '',
      '输出要求：只生成当前这一屏；画面完整、主体清晰、无水印，不展示操作界面或生成参数。',
    ].filter(Boolean).join('\n');

    return [{
      id: `prompt-variant-sequence-${timestamp}-${itemNumber}`,
      title,
      description: (body || heading || title).replace(/\s+/g, ' ').slice(0, 72),
      prompt,
      selected: true,
    }];
  });
}

/** Builds a count-complete local plan while preserving numbered Skill screens. */
export function createImageSkillAssistantFallbackVariants(
  skill: ImageSkillDefinition,
  draft: CanvasImageSkillConfig,
  fallbackPrompt = '',
  expectedCount = resolveImageSkillOutputSpec(skill, draft).count,
) {
  const targetCount = Math.max(1, Math.min(MAX_IMAGE_SKILL_PLAN_COUNT, expectedCount));
  const sequenceVariants = createNumberedSkillSequenceVariants(skill, draft);
  const genericVariants = createFallbackPromptVariants(draft, fallbackPrompt);
  const source = sequenceVariants.length ? sequenceVariants : genericVariants;

  return Array.from({ length: targetCount }, (_, index) => {
    const variant = source[index] ?? genericVariants[index % genericVariants.length];
    return {
      ...variant,
      id: `${variant.id}-${index + 1}`,
      title: source[index]?.title ?? `${variant.title} ${index + 1}`,
    };
  });
}

/** Never lets a partial model response replace a count-complete Skill plan. */
export function completeImageSkillPromptVariants(
  primary: CanvasImageSkillPromptVariant[],
  fallback: CanvasImageSkillPromptVariant[],
  expectedCount: number,
  existing: CanvasImageSkillPromptVariant[] = [],
) {
  const targetCount = Math.max(1, Math.min(MAX_IMAGE_SKILL_PLAN_COUNT, expectedCount));
  const slots: Array<CanvasImageSkillPromptVariant | undefined> = Array.from({ length: targetCount });
  const unnumbered: CanvasImageSkillPromptVariant[][] = [];
  const sequenceNumber = (variant: CanvasImageSkillPromptVariant) => {
    const text = [variant.title, variant.description].filter(Boolean).join('\n');
    const match = text.match(/第\s*([零〇一二两三四五六七八九十\d]{1,4})\s*(?:屏|页面|页|镜头|分镜|帧|张|组|条|套)/i)
      ?? text.match(/(?:screen|page|slide|shot|frame|item)\s*#?\s*(\d{1,3})/i)
      ?? text.match(/(\d{1,3})\s*(?:ページ|枚目)/i);
    const number = parseImageSkillPlanCount(match?.[1]);
    return number && number <= targetCount ? number : undefined;
  };

  [fallback, existing, primary].forEach((group) => {
    const deferred: CanvasImageSkillPromptVariant[] = [];
    group.forEach((variant) => {
      const number = sequenceNumber(variant);
      if (number) slots[number - 1] = variant;
      else deferred.push(variant);
    });
    unnumbered.unshift(deferred);
  });

  const deferred = unnumbered.flat();
  let deferredIndex = 0;
  for (let index = 0; index < slots.length; index += 1) {
    if (!slots[index]) {
      slots[index] = deferred[deferredIndex];
      deferredIndex += 1;
    }
  }

  return slots.filter(
    (variant): variant is CanvasImageSkillPromptVariant => Boolean(variant),
  );
}

export function parsePromptVariants(
  content: string,
  fallback: CanvasImageSkillPromptVariant[],
  limit = MAX_IMAGE_SKILL_PLAN_COUNT,
): CanvasImageSkillPromptVariant[] {
  try {
    const parsed = JSON.parse(extractJsonObject(content)) as Record<string, unknown>;
    const prompts = Array.isArray(parsed.prompts) ? parsed.prompts : [];
    const timestamp = Date.now();
    const variants = prompts.slice(0, Math.max(1, Math.min(MAX_IMAGE_SKILL_PLAN_COUNT, limit))).flatMap((item, index) => {
      if (!item || typeof item !== 'object') return [];
      const source = item as Record<string, unknown>;
      const prompt = String(source.prompt || '').trim();
      if (!prompt) return [];
      return [{
        id: `prompt-variant-${timestamp}-${index + 1}`,
        title: String(source.title || fallback[index]?.title || `方案 ${index + 1}`).trim(),
        description: String(source.description || fallback[index]?.description || '').trim(),
        prompt,
        selected: true,
      }];
    });
    return variants.length ? variants : fallback;
  } catch {
    return fallback;
  }
}

export function buildPromptVariantRequest(
  skill: ImageSkillDefinition,
  draft: CanvasImageSkillConfig,
  promptCount = resolveImageSkillOutputSpec(skill, draft).count,
) {
  const platform = IMAGE_SKILL_PLATFORMS.find((item) => item.id === draft.platform);
  const style = IMAGE_SKILL_STYLES.find((item) => item.id === draft.stylePreset);
  const requirements = draft.quickRequirements?.join('、') || '无额外要求';
  return [
    `Generate exactly ${Math.max(1, Math.min(MAX_IMAGE_SKILL_PLAN_COUNT, promptCount))} distinct, self-contained prompt variants.`,
    `请基于“${skill.title}”任务，为运营人员生成 ${Math.max(1, Math.min(MAX_IMAGE_SKILL_PLAN_COUNT, promptCount))} 个可以直接执行的图片生成 Prompt。`,
    `Skill 规则：${skill.instruction}`,
    `用户需求：${draft.brief.trim()}`,
    `投放平台：${platform?.label ?? '无'}`,
    `场景风格：${style?.label ?? '无'}`,
    `补充约束：${requirements}`,
    '',
    '所有方案必须有明确差异，连续页面任务则每个方案对应一个独立页面。',
    `Return exactly ${Math.max(1, Math.min(MAX_IMAGE_SKILL_PLAN_COUNT, promptCount))} distinct directions or sequence items.`,
    '必须完整保留 Skill 规则与用户明确提出的主体、品牌、文字和构图约束。',
    '每个 Prompt 必须自包含，不能引用“上一条”“同上”或其他方案。',
    '只返回 JSON，不要使用 Markdown。格式：',
    '{"prompts":[{"title":"方向名称","description":"20字内方向说明","prompt":"完整Prompt"}]}',
  ].join('\n');
}
export function buildImageSkillAssistantRequest(
  skill: ImageSkillDefinition,
  draft: CanvasImageSkillConfig,
  imageCount: number,
  promptCount = resolveImageSkillOutputSpec(skill, draft).count,
  requestedOutputSpec = resolveImageSkillOutputSpec(skill, draft),
  enforceOutputCount = requestedOutputSpec.countSource !== 'default',
) {
  const policy = skill.assistantPolicy;
  const platform = IMAGE_SKILL_PLATFORMS.find((item) => item.id === draft.platform);
  const style = IMAGE_SKILL_STYLES.find((item) => item.id === draft.stylePreset);
  const currentPlans = (draft.promptVariants ?? []).map((variant, index) => ({
    index: index + 1,
    title: variant.title,
    description: variant.description ?? '',
    internalPrompt: variant.prompt,
  }));
  const requiredFacts = policy?.requiredFacts?.length
    ? policy.requiredFacts
    : ['the operator goal', 'the intended output or usage', 'important constraints'];
  const optionalFacts = policy?.optionalFacts ?? [];
  const targetCount = Math.max(1, Math.min(MAX_IMAGE_SKILL_PLAN_COUNT, promptCount));
  const countInstruction = !enforceOutputCount
    ? `Ignore saved, default, manual, and previous plan counts. Derive the complete deliverable structure only from the full active Skill and return every required item in one response (maximum ${MAX_IMAGE_SKILL_PLAN_COUNT}).`
    : `The required output is ${targetCount}${requestedOutputSpec.unitLabel}. Return exactly ${targetCount} executable items.`;

  return [
    'You are a multimodal Skill execution assistant for operations staff.',
    'Inspect every attached image carefully and combine visible evidence with the active Skill instructions.',
    'The active Skill is the authoritative execution contract. Do not change its deliverable count, sequence order, scope, or per-item requirements. Your role is to apply the reference material and confirmed operator facts to every required item.',
    'Do not expose chain-of-thought. Do not put raw image-generation prompts in the operator-facing reply.',
    `Active Skill: ${skill.title}`,
    `Skill description: ${skill.description}`,
    `Skill instruction: ${skill.instruction}`,
    `Current operator brief: ${draft.brief.trim() || '(not provided yet)'}`,
    `Current platform: ${platform?.label ?? 'none'}`,
    `Current style preset: ${style?.label ?? 'none'}`,
    `Uploaded reference image count: ${imageCount}`,
    `Vision is required: ${policy?.visionRequired ? 'yes' : 'no'}`,
    `Required facts: ${JSON.stringify(requiredFacts)}`,
    `Optional facts: ${JSON.stringify(optionalFacts)}`,
    `Count mode: ${enforceOutputCount ? 'fixed by explicit Skill/request text' : 'derive only from the full Skill'}`,
    enforceOutputCount
      ? `Resolved output structure: ${JSON.stringify(requestedOutputSpec)}`
      : 'Resolved output structure: not pre-limited by the application; the complete Skill is authoritative.',
    countInstruction,
    currentPlans.length
      ? `Existing hidden plans that may be refined by number or title: ${JSON.stringify(currentPlans)}`
      : 'There are no existing plans yet.',
    '',
    'Workflow rules:',
    '1. First extract concise, verifiable image findings. Never claim to see details that are not visible. Also return a short imageSummary title and subtitle that identify the uploaded material for an operator.',
    '2. If required information is missing, set stage to needs-input, ask only the 1-3 most useful questions, provide quickReplies, and return an empty prompts array.',
    '3. If the task is a numbered sequence (screens, pages, slides, shots or frames), set outputSpec.mode to sequence and create one prompt per sequence item. Never return several whole-sequence alternatives.',
    !enforceOutputCount
      ? `4. When ready, infer outputSpec.count and return exactly that many prompts (maximum ${MAX_IMAGE_SKILL_PLAN_COUNT}).`
      : `4. When ready, return exactly ${targetCount} prompts.`,
    '5. The reply is short natural language for an operator. The prompt field is internal execution data and must not be repeated in reply or description.',
    '6. Each ready plan must be self-contained and preserve product identity, text, logo, composition, and other explicit constraints.',
    '7. When the operator refers to an existing plan by number or title, update that plan instead of ignoring the existing context.',
    '8. Never paginate a sequence, stop after the first few items, or ask whether to continue. When the count is resolved, return the complete prompts array from item 1 through the final item in this response.',
    '',
    'Return strict JSON only, without Markdown:',
    '{"stage":"needs-input|ready","reply":"short operator-facing response","outputSpec":{"mode":"alternatives|sequence","unitLabel":"个|屏|页|镜头|帧|张","count":10,"countSource":"user|skill|assistant|manual|default"},"imageSummary":{"title":"short material name","subtitle":"short visual classification"},"imageFindings":["concise visible fact"],"missingFields":["missing fact"],"quickReplies":["short selectable answer"],"prompts":[{"title":"solution name or sequence item title","description":"operator-facing visual summary","prompt":"hidden complete execution prompt"}]}',
  ].join('\n');
}

export type ImageSkillAssistantStage = 'needs-input' | 'ready';

function assistantStringList(value: unknown, limit: number) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
      .map((item) => item.trim())
      .slice(0, limit)
    : [];
}

function assistantFindings(value: unknown) {
  if (Array.isArray(value)) return assistantStringList(value, 8);
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value as Record<string, unknown>)
    .flatMap(([key, item]) => {
      if (typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean') {
        return [`${key}: ${String(item)}`];
      }
      return [];
    })
    .slice(0, 8);
}
export interface ImageSkillAssistantResponse {
  reply: string;
  prompts: CanvasImageSkillPromptVariant[];
  stage: ImageSkillAssistantStage;
  imageFindings: string[];
  missingFields: string[];
  quickReplies: string[];
  outputSpec?: CanvasImageSkillOutputSpec;
  imageSummary?: {
    title: string;
    subtitle?: string;
  };
}

/** Detects model-created pagination questions that must not block a resolved Skill sequence. */
export function isImageSkillContinuationConfirmation(
  response: Pick<ImageSkillAssistantResponse, 'reply' | 'missingFields' | 'quickReplies'>,
) {
  const replyAndFields = [response.reply, ...response.missingFields].join('\n');
  const quickReplies = response.quickReplies.join('\n');
  const continuationPattern = /继续|接着|补齐|剩余|余下|后续|continue|remaining|rest\s+of/i;
  const deliverablePattern = /屏|页面|页|镜头|分镜|帧|张|方案|条|screen|page|slide|shot|frame|item|prompt|\d+\s*[-~—至到]\s*\d+/i;
  const confirmationPattern = /是否|要不要|需不需要|请确认|可以继续|would\s+you\s+like|should\s+i|can\s+i/i;

  return continuationPattern.test(quickReplies) && deliverablePattern.test(quickReplies)
    || continuationPattern.test(replyAndFields)
      && deliverablePattern.test(replyAndFields)
      && confirmationPattern.test(replyAndFields);
}

function freePromptGroups(content: string) {
  const normalized = content.trim();
  if (!normalized) return [];
  const numberedSections = normalized
    .split(/(?=^\s*(?:\u7b2c\s*\d+\s*(?:\u5c4f|\u9875|\u7ec4|\u6761)|(?:screen|page|prompt)\s*\d+)\s*(?:[|\uff5c:：]|$))/im)
    .map((item) => item.trim())
    .filter(Boolean);
  if (numberedSections.length > 1) return numberedSections;
  const paragraphs = normalized.split(/\r?\n\s*\r?\n+/).map((item) => item.trim()).filter(Boolean);
  if (paragraphs.length > 1) return paragraphs;
  const lines = normalized.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
  const bulletLines = lines.filter((line) => /^(?:[-*]|\d+[.)、])\s+/.test(line));
  if (lines.length > 1 && bulletLines.length === lines.length) {
    return bulletLines.map((line) => line.replace(/^(?:[-*]|\d+[.)、])\s+/, '').trim()).filter(Boolean);
  }
  return [normalized];
}

/** Creates direct executable fallback tasks when the assistant is unavailable. */
export function createFreePromptVariants(
  content: string,
  startIndex = 0,
  referenceAssetIds: string[] = [],
): CanvasImageSkillPromptVariant[] {
  const timestamp = Date.now();
  return freePromptGroups(content)
    .slice(0, MAX_IMAGE_SKILL_PLAN_COUNT)
    .map((prompt, index) => ({
      id: `free-prompt-${timestamp}-${index + 1}`,
      title: `\u4efb\u52a1 ${startIndex + index + 1}`,
      description: prompt.replace(/\s+/g, ' ').slice(0, 72),
      prompt,
      selected: true,
      ...(referenceAssetIds.length ? { referenceAssetIds: [...referenceAssetIds] } : {}),
    }));
}

function assistantImageSummary(value: unknown): ImageSkillAssistantResponse['imageSummary'] {
  if (!value || typeof value !== 'object') return undefined;
  const record = value as Record<string, unknown>;
  const title = typeof record.title === 'string' ? record.title.trim() : '';
  const subtitle = typeof record.subtitle === 'string' ? record.subtitle.trim() : '';
  if (!title) return undefined;
  return {
    title,
    ...(subtitle ? { subtitle } : {}),
  };
}

export function parseImageSkillAssistantResponse(
  content: string,
  fallback: CanvasImageSkillPromptVariant[],
  limit = MAX_IMAGE_SKILL_PLAN_COUNT,
): ImageSkillAssistantResponse {
  try {
    const parsed = JSON.parse(extractJsonObject(content)) as Record<string, unknown>;
    const rawStage = String(parsed.stage ?? '').trim().toLowerCase();
    const hasPrompts = Array.isArray(parsed.prompts) && parsed.prompts.some((item) => (
      Boolean(item && typeof item === 'object' && String((item as Record<string, unknown>).prompt ?? '').trim())
    ));
    const stage: ImageSkillAssistantStage = rawStage === 'needs-input' || rawStage === 'needs_input'
      ? 'needs-input'
      : 'ready';
    return {
      reply: typeof parsed.reply === 'string'
        ? parsed.reply.trim()
        : typeof parsed.assistantReply === 'string'
          ? parsed.assistantReply.trim()
          : '',
      prompts: stage === 'needs-input' && !hasPrompts ? [] : parsePromptVariants(content, fallback, limit),
      stage,
      imageFindings: assistantFindings(parsed.imageFindings),
      missingFields: assistantStringList(parsed.missingFields, 8),
      quickReplies: assistantStringList(parsed.quickReplies, 6),
      outputSpec: normalizeImageSkillOutputSpec(parsed.outputSpec),
      imageSummary: assistantImageSummary(parsed.imageSummary),
    };
  } catch {
    return {
      reply: '',
      prompts: fallback,
      stage: 'ready',
      imageFindings: [],
      missingFields: [],
      quickReplies: [],
      outputSpec: undefined,
      imageSummary: undefined,
    };
  }
}
