import type {
  CanvasImageSkillConfig,
  CanvasImageSkillOutputSpec,
  CanvasImageSkillPromptVariant,
} from '../../types';
import {
  IMAGE_SKILL_PLATFORMS,
  compileImageSkillPrompt,
  type ImageSkillDefinition,
} from './imageSkillRegistry';
import {
  MAX_IMAGE_SKILL_PLAN_COUNT,
  normalizeImageSkillOutputSpec,
  parseImageSkillPlanCount,
  resolveImageSkillOutputSpec,
} from './imageSkillOutputSpec';
import {
  compileImageSkillExecutionSpec,
  normalizeImageSkillExecutionSpec,
} from './imageSkillExecutionSpec';

export {
  compileImageSkillExecutionSpec,
  normalizeImageSkillExecutionSpec,
} from './imageSkillExecutionSpec';

const VARIANT_DIRECTIONS = [
  {
    title: '忠实执行 01',
    description: '严格落实 Skill 原文定义的第一项可执行方向',
  },
  {
    title: '忠实执行 02',
    description: '仅在 Skill 明确允许的范围内形成差异',
  },
  {
    title: '忠实执行 03',
    description: '不添加 Skill 未声明的固定风格或构图规则',
  },
  {
    title: '忠实执行 04',
    description: '按 Skill 原文与用户输入生成独立可执行方案',
  },
  {
    title: '忠实执行 05',
    description: '保持 Skill 约束完整，不自行补充业务规则',
  },
  {
    title: '忠实执行 06',
    description: '保持 Skill 的输出目标、顺序和范围不变',
  },
  {
    title: '忠实执行 07',
    description: '只使用 Skill 允许的视觉自由度',
  },
  {
    title: '忠实执行 08',
    description: '不使用通用模板覆盖 Skill 的专属方法',
  },
  {
    title: '忠实执行 09',
    description: '完整保留 Skill 中明确要求的文字与视觉元素',
  },
  {
    title: '忠实执行 10',
    description: '执行前逐项核对 Skill 原文，避免遗漏或弱化',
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
    prompt: [
      basePrompt,
      `本地方案标识：${direction.title}。`,
      '执行要求：严格按照 Skill 原文；只在 Skill 明确允许的自由度内形成差异，不新增、删除或改写任何要求。',
    ].join('\n'),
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

interface NaturalPromptParseResult {
  prompts: CanvasImageSkillPromptVariant[];
  reply: string;
  unitLabel: string;
  needsInput: boolean;
  imageFindings: string[];
  missingFields: string[];
  quickReplies: string[];
  imageSummary?: ImageSkillAssistantResponse['imageSummary'];
}

function cleanNaturalLabel(value: string) {
  return value
    .replace(/[*_`#]/g, '')
    .replace(/^\s*[-+]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeLabeledQuickReply(value: string) {
  const cleaned = cleanNaturalLabel(value);
  const labeled = cleaned.match(/^(?:选项\s*)?([A-ZＡ-Ｚ])\s*(?:[|｜:：.)、-]\s*)?(.+)$/i);
  if (!labeled) return cleaned;
  const key = labeled[1].normalize('NFKC').toUpperCase();
  const action = cleanNaturalLabel(labeled[2]);
  return action ? `${key} · ${action}` : key;
}

export function parseNaturalNeedsInputMetadata(content: string) {
  const summaryTitle = cleanNaturalLabel(
    content.match(/(?:imageSummary\s*)?标题\s*[:：]\s*([^\r\n]+)/i)?.[1] ?? '',
  );
  const summarySubtitle = cleanNaturalLabel(
    content.match(/(?:imageSummary\s*)?副标题\s*[:：]\s*([^\r\n]+)/i)?.[1] ?? '',
  );
  const findingsSection = content.match(
    /(?:可确认的图片信息|可确认的图片事实|已识别信息|图片识别(?:初步)?结果(?:\s*[（(][^）)\r\n]*[）)])?)\s*[:：]?\s*([\s\S]*?)(?=\r?\n\s*(?:\*{0,2})?(?:未确认|还需要确认|当前缺少|仍缺少|根据当前\s*Skill|\d+\s*[.)、])|$)/i,
  )?.[1] ?? '';
  const imageFindings = findingsSection.split(/\r?\n/)
    .filter((line) => /^\s*[-+•]\s*/.test(line))
    .map(cleanNaturalLabel)
    .filter(Boolean)
    .slice(0, 8);
  const explicitMissingSection = content.match(
    /(?:当前|目前|仍然|仍)?\s*(?:缺少以下)?(?:必要)?信息[^\r\n：:]*[:：]\s*([\s\S]*?)(?=\r?\n\s*(?:请补充以上信息|补充以上信息|快速选项|快捷(?:回复|回答|选项)|可选(?:回复|回答)|options?)\s*[:：]?|$)/i,
  )?.[1] ?? '';
  const missingFieldSource = explicitMissingSection || content;
  const missingFields = Array.from(missingFieldSource.matchAll(/^\s*\d+\s*[.)、]\s*([^\r\n]+)/gim))
    .map((match) => cleanNaturalLabel(match[1]))
    .filter((value) => Boolean(explicitMissingSection)
      || /(?:什么|是否|请确认|请补充|请选择|哪(?:个|些|里)|多少|如何|能否|可否|[？?])/.test(value))
    .slice(0, 6);

  const explicitOptions = Array.from(content.matchAll(
    /(?:快捷(?:回复|回答|选项)|快速(?:回复|回答|选项)|可选(?:回复|回答)|options?)\s*[:：]\s*([^\r\n]+)/gi,
  )).flatMap((match) => match[1].split(/[|｜、，,；;]/));
  const hasQuickOptionHeading = /(?:快捷(?:回复|回答|选项)|快速(?:回复|回答|选项)|可选(?:回复|回答)|options?)\s*[:：]/i.test(content);
  const labeledLineOptions = hasQuickOptionHeading
    ? Array.from(content.matchAll(/^\s*(?:[-*]\s*)?(?:选项\s*)?([A-ZＡ-Ｚ])\s*[|｜:：.)、-]\s*([^\r\n]+)/gim))
      .map((match) => normalizeLabeledQuickReply(`${match[1]} | ${match[2]}`))
    : [];
  const exampleOptions = Array.from(content.matchAll(/例如\s*[:：]\s*([^\r\n]+)/gi))
    .flatMap((match) => match[1]
      .replace(/\s*等[。.]?\s*$/i, '')
      .split(/[|｜、，,；;]/));
  const normalizedExplicitOptions = explicitOptions
    .map(normalizeLabeledQuickReply)
    .filter((value) => value.length >= 2 && value.length <= 72);
  const normalizedExampleOptions = exampleOptions
    .map(cleanNaturalLabel)
    .filter((value) => value.length >= 2 && value.length <= 48);
  const authoredQuickReplies = labeledLineOptions.length
    ? labeledLineOptions
    : normalizedExplicitOptions;
  const quickReplies = Array.from(new Set(
    authoredQuickReplies.length ? authoredQuickReplies : normalizedExampleOptions,
  ));
  if (!authoredQuickReplies.length && /实际销售产品信息|产品正式名称|销售产品信息/.test(content)) {
    quickReplies.push('按当前图片识别结果确认产品');
  }
  const officialMaterialRequested = content.split(/\r?\n/).some((line) => (
    /官方资料|识别报告|认证文件|配方说明/.test(line)
    && /是否|有无|已有|请(?:提供|补充|上传)|能否提供|可否提供/.test(line)
    && !/我会[^。！？?]*(?:输出|生成|整理|提供)/.test(line)
  ));
  if (!authoredQuickReplies.length && officialMaterialRequested) {
    quickReplies.push('暂无官方资料，按图片可见信息继续');
  }

  return {
    imageFindings,
    missingFields,
    quickReplies: Array.from(new Set(quickReplies)).slice(0, 6),
    imageSummary: summaryTitle || summarySubtitle ? {
      title: summaryTitle || '本轮商品参考图',
      ...(summarySubtitle ? { subtitle: summarySubtitle } : {}),
    } : undefined,
  };
}

function cleanNaturalPrompt(value: string) {
  return value
    .replace(/^\s*```[^\r\n]*\r?\n?/i, '')
    .replace(/\r?\n?```\s*$/i, '')
    .replace(/(?:^|\r?\n)\s*-{3,}\s*(?=$|\r?\n)/g, '\n')
    .replace(/^\s*(?:生图)?提示词\s*[:：]\s*/i, '')
    .replace(/^\s*prompt\s*[:：]\s*/i, '')
    .trim();
}

function parseNaturalPromptResponse(
  content: string,
  fallback: CanvasImageSkillPromptVariant[],
  limit: number,
): NaturalPromptParseResult {
  const normalized = content.trim();
  const emptyResult: NaturalPromptParseResult = {
    prompts: [],
    reply: normalized,
    unitLabel: '个',
    needsInput: false,
    imageFindings: [],
    missingFields: [],
    quickReplies: [],
  };
  if (!normalized) return emptyResult;

  const headingPattern = /^(?:\s*#{1,6}\s*)?(?:[-*+]\s*)?(?:\*{1,2}|__)?(?:(?:第\s*(\d+)\s*(屏|页|组|条|张|镜头|帧))|(?:(screen|page|prompt|slide|shot|frame)\s*#?\s*(\d+))|(?:(\d+)\s*[.)、]\s*))\s*(?:[|｜:：\-—]\s*)?([^\r\n]*?)(?:\*{1,2}|__)?\s*$/gim;
  const headings = Array.from(normalized.matchAll(headingPattern));
  const explicitHeadings = headings.filter((match) => Boolean(match[1] || match[3]));
  const selectedHeadings = explicitHeadings.length ? explicitHeadings : headings.length > 1 ? headings : [];
  const hasExecutablePromptSections = selectedHeadings.length > 0
    && (normalized.match(/(?:^|\r?\n)\s*(?:生图)?提示词\s*[:：]/gi)?.length ?? 0) >= selectedHeadings.length;
  const needsInputMarker = normalized.match(/\[?NEEDS[_\s-]?INPUT\]?/i);
  const numberedQuestionCount = normalized.split(/\r?\n/).filter((line) => (
    /^\s*\d+\s*[.)、]\s*/.test(line)
    && /(?:什么|是否|请确认|请补充|请选择|哪(?:个|些|里)|多少|如何|能否|可否|[？?])/.test(line)
  )).length;
  const clarificationLanguage = /待确认|未确认|需要(?:你|您)?确认|还需(?:要)?确认|请补充|确认以下|确认以上|等待确认|补充以下信息|还没有形成(?:可执行)?方案|尚未形成(?:可执行)?方案/i.test(normalized);
  const needsInput = !hasExecutablePromptSections && (
    Boolean(needsInputMarker)
    || numberedQuestionCount > 0
    || clarificationLanguage
    || /(?:还需要|请补充|请确认|需要确认|请选择|请告诉我)[^。！？\r\n]{0,120}[？?]\s*$/i.test(normalized)
  );
  if (needsInput) {
    const replyStart = needsInputMarker?.index === undefined
      ? 0
      : needsInputMarker.index + needsInputMarker[0].length;
    const reply = normalized.slice(replyStart).trim() || '还需要补充一些信息后才能整理页面方案。';
    return {
      ...emptyResult,
      reply,
      needsInput: true,
      ...parseNaturalNeedsInputMetadata(reply),
    };
  }
  const targetLimit = Math.max(1, Math.min(MAX_IMAGE_SKILL_PLAN_COUNT, limit));
  const timestamp = Date.now();

  if (selectedHeadings.length) {
    const reply = normalized.slice(0, selectedHeadings[0].index ?? 0).trim();
    const prompts = selectedHeadings.slice(0, targetLimit).flatMap((heading, index) => {
      const bodyStart = (heading.index ?? 0) + heading[0].length;
      const bodyEnd = selectedHeadings[index + 1]?.index ?? normalized.length;
      const headingNumber = Number.parseInt(heading[1] || heading[4] || heading[5] || `${index + 1}`, 10);
      const unit = heading[2]
        || (/screen/i.test(heading[3] || '') ? '屏' : /page|slide/i.test(heading[3] || '') ? '页' : '组');
      const headingDetail = cleanNaturalLabel(heading[6] || '');
      const body = cleanNaturalPrompt(normalized.slice(bodyStart, bodyEnd));
      const prompt = body || cleanNaturalPrompt(headingDetail);
      if (!prompt) return [];
      return [{
        id: `prompt-variant-natural-${timestamp}-${index + 1}`,
        title: headingDetail || fallback[index]?.title || `第${headingNumber}${unit}`,
        description: prompt.replace(/\s+/g, ' ').slice(0, 72),
        prompt,
        selected: true,
      }];
    });
    return {
      prompts,
      reply,
      unitLabel: selectedHeadings[0]?.[2]
        || (/page|slide/i.test(selectedHeadings[0]?.[3] || '') ? '页' : '屏'),
      needsInput: false,
      imageFindings: [],
      missingFields: [],
      quickReplies: [],
    };
  }

  const fencedPrompts = Array.from(normalized.matchAll(/```(?:prompt|text)?\s*\r?\n([\s\S]*?)```/gi))
    .map((match) => cleanNaturalPrompt(match[1]))
    .filter(Boolean)
    .slice(0, targetLimit);
  if (fencedPrompts.length) {
    return {
      prompts: fencedPrompts.map((prompt, index) => ({
        id: `prompt-variant-natural-${timestamp}-${index + 1}`,
        title: fallback[index]?.title || `方案 ${index + 1}`,
        description: prompt.replace(/\s+/g, ' ').slice(0, 72),
        prompt,
        selected: true,
      })),
      reply: normalized.slice(0, normalized.indexOf('```')).trim(),
      unitLabel: fencedPrompts.length > 1 ? '组' : '个',
      needsInput: false,
      imageFindings: [],
      missingFields: [],
      quickReplies: [],
    };
  }

  const labeledPrompt = normalized.match(/(?:^|\r?\n)\s*(?:生图)?提示词\s*[:：]\s*([\s\S]+)$/i)
    ?? normalized.match(/(?:^|\r?\n)\s*prompt\s*[:：]\s*([\s\S]+)$/i);
  const singlePrompt = cleanNaturalPrompt(labeledPrompt?.[1] ?? '');
  if (!singlePrompt) return { ...emptyResult, needsInput };
  return {
    prompts: [{
      id: `prompt-variant-natural-${timestamp}-1`,
      title: fallback[0]?.title || '方案 1',
      description: singlePrompt.replace(/\s+/g, ' ').slice(0, 72),
      prompt: singlePrompt,
      selected: true,
    }],
    reply: labeledPrompt ? normalized.slice(0, labeledPrompt.index ?? 0).trim() : '',
    unitLabel: '个',
    needsInput: false,
    imageFindings: [],
    missingFields: [],
    quickReplies: [],
  };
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
      const executionSpec = normalizeImageSkillExecutionSpec(source.execution ?? source.executionSpec);
      const authoredPrompt = String(source.prompt || '').trim();
      // Execution-only responses remain readable for old saved plans, but a
      // complete page prompt from the planner is always the source of truth.
      const prompt = authoredPrompt || (executionSpec
        ? compileImageSkillExecutionSpec(executionSpec)
        : '');
      if (!prompt) return [];
      return [{
        id: `prompt-variant-${timestamp}-${index + 1}`,
        title: String(source.title || fallback[index]?.title || `方案 ${index + 1}`).trim(),
        description: String(source.description || fallback[index]?.description || '').trim(),
        prompt,
        selected: true,
        ...(executionSpec ? { executionSpec } : {}),
      }];
    });
    return variants.length ? variants : fallback;
  } catch {
    const natural = parseNaturalPromptResponse(content, fallback, limit);
    return natural.prompts.length ? natural.prompts : fallback;
  }
}

export function buildPromptVariantRequest(
  skill: ImageSkillDefinition,
  draft: CanvasImageSkillConfig,
  promptCount = resolveImageSkillOutputSpec(skill, draft).count,
) {
  const platform = IMAGE_SKILL_PLATFORMS.find((item) => item.id === draft.platform);
  const requirements = draft.quickRequirements?.join('、') || '无额外要求';
  return [
    `Generate exactly ${Math.max(1, Math.min(MAX_IMAGE_SKILL_PLAN_COUNT, promptCount))} distinct, self-contained structured execution plans.`,
    `请基于“${skill.title}”任务，为运营人员生成 ${Math.max(1, Math.min(MAX_IMAGE_SKILL_PLAN_COUNT, promptCount))} 个结构化执行方案。`,
    `Skill 规则：${skill.instruction}`,
    `用户需求：${draft.brief.trim()}`,
    `投放平台：${platform?.label ?? '无'}`,
    `补充约束：${requirements}`,
    '',
    '连续页面任务中，每个方案对应 Skill 指定的一个独立页面；备选方向只可在 Skill 明确允许的自由度内形成差异。',
    `Return exactly ${Math.max(1, Math.min(MAX_IMAGE_SKILL_PLAN_COUNT, promptCount))} Skill-compliant directions or sequence items.`,
    'Skill 原文是最高优先级。必须完整保留其要求以及用户明确提出的主体、品牌、文字和构图约束，不得套用固定分类模板。',
    '如果附带参考图，参考图是当前主体身份的唯一来源；若 Skill 明确要求对主体做变换，则只执行 Skill 明确指定的变换。Skill 原文中的商品、品牌、文案、规格和案例只可作为方法示例，禁止复制为当前主体。',
    '每个方案必须自包含，不能引用“上一条”“同上”或其他方案。',
    'Write one complete, self-contained image-generation prompt for every item. Each prompt must fully describe only that page and must not refer to another page, the Skill file, or hidden context.',
    'JSON is not required. Prefer a simple numbered text response using this format:',
    '第1屏 | 页面标题',
    '提示词：该页面完整、可直接用于生图的提示词',
    '第2屏 | 页面标题',
    '提示词：该页面完整、可直接用于生图的提示词',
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
  const currentPlans = (draft.promptVariants ?? []).map((variant, index) => ({
    index: index + 1,
    title: variant.title,
    description: variant.description ?? '',
    prompt: variant.prompt,
    execution: variant.executionSpec,
  }));
  const requiredFacts = policy?.requiredFacts ?? [];
  const optionalFacts = policy?.optionalFacts ?? [];
  const targetCount = Math.max(1, Math.min(MAX_IMAGE_SKILL_PLAN_COUNT, promptCount));
  const countInstruction = !enforceOutputCount
    ? `Ignore saved, default, manual, and previous plan counts. Derive the complete deliverable structure only from the full active Skill and return every required item in one response (maximum ${MAX_IMAGE_SKILL_PLAN_COUNT}).`
    : `The required output is ${targetCount}${requestedOutputSpec.unitLabel}. Return exactly ${targetCount} executable items.`;

  return [
    'You are the language model runtime for the active Skill, not an independent creative director.',
    'When reference images are attached, inspect them carefully. Otherwise use the cached recognition context supplied by the application.',
    'The active Skill is the sole task and creative authority. Execute it faithfully. Do not reinterpret, improve, simplify, expand, replace, or override it with your own preferred workflow.',
    'Do not invent requirements, questions, page types, selling points, platforms, styles, copy, or visual directions that are not required by the active Skill or explicitly provided by the operator.',
    'Do not change the Skill deliverable count, sequence order, scope, or per-item requirements. Your role is only to apply the reference material and confirmed operator facts to the active Skill.',
    'Do not expose chain-of-thought. Keep the operator-facing reply short and provide one complete image-generation prompt for every page.',
    `Active Skill: ${skill.title}`,
    `Skill description: ${skill.description}`,
    '[ACTIVE SKILL — VERBATIM, HIGHEST PRIORITY]',
    skill.instruction,
    '[END ACTIVE SKILL]',
    `Current operator brief: ${draft.brief.trim() || '(not provided yet)'}`,
    `Current platform: ${platform?.label ?? 'none'}`,
    `Current project reference image count: ${imageCount}`,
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
    '1. Extract only concise, verifiable image findings needed to execute the active Skill. Never claim to see details that are not visible. Also return a short imageSummary title and subtitle that identify the uploaded material for the operator.',
    '2. Ask questions only when information explicitly required by the active Skill is missing. Ask no more than 1-3 questions at a time and do not create page prompts until those required facts are confirmed.',
    '3. If the task is a numbered sequence (screens, pages, slides, shots or frames), set outputSpec.mode to sequence and create one prompt per sequence item. Never return several whole-sequence alternatives.',
    !enforceOutputCount
      ? `4. When ready, infer outputSpec.count and return exactly that many prompts (maximum ${MAX_IMAGE_SKILL_PLAN_COUNT}).`
      : `4. When ready, return exactly ${targetCount} prompts.`,
    '5. Every page prompt must be complete, self-contained, and directly implement that exact page of the active Skill without adding a new creative direction.',
    '6. Preserve all active Skill requirements verbatim in meaning; formatting the result into executable prompts must not alter the Skill.',
    '7. When the operator refers to an existing plan by number or title, update that plan instead of ignoring the existing context.',
    '8. Never paginate a sequence, stop after the first few items, or ask whether to continue. When the count is resolved, return the complete prompts array from item 1 through the final item in this response.',
    '9. Do not summarize, reinterpret, replace, weaken, or creatively extend the active Skill. Platform and style fields are supplemental operator context only and must be ignored where they conflict with the active Skill.',
    '10. Copy visible text exactly only when the active Skill or operator explicitly requests that text. Never introduce marketing copy on your own.',
    '11. When a product reference image is attached, use it as the sole current-product identity source unless the active Skill explicitly requires a transformation. Skill examples teach method only; never substitute their sample product, brand, feature, specification, headline, or subject for the current product.',
    '',
    'JSON is optional and never required.',
    'If information is still missing, start with [NEEDS_INPUT] and ask the operator directly. End with one line formatted as “快捷选项：选项A | 选项B | 选项C” so the operator can confirm by clicking instead of typing. Provide 2-6 concise, directly usable answers. Do not output page headings, prompt sections, JSON, Python, tool calls, or analysis code in this state.',
    'When ready, return one numbered text section per page:',
    '第1屏 | 页面标题',
    '提示词：该页面完整、可直接用于生图的提示词',
    '第2屏 | 页面标题',
    '提示词：该页面完整、可直接用于生图的提示词',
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
  /** True when every returned plan has a usable prompt, authored or compiled. */
  hasCompletePrompts: boolean;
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

/** Detects an operator decision to proceed using only facts visible in the current reference image. */
export function isImageSkillVisibleFactsContinuationRequest(content: string) {
  const normalized = content.replace(/\s+/g, '').trim();
  if (!normalized) return false;

  const proceedPattern = /继续|制作|生成|执行|开始|整理|proceed|continue|generate/i;
  const visibleEvidencePattern = /(?:当前|按|仅用|仅使用).{0,10}(?:图片|素材|信息|卖点).{0,10}(?:可见|已确认)|(?:可见|已确认).{0,10}(?:图片|素材|信息|卖点)/i;
  const noMoreFactsPattern = /(?:暂无|没有|无需|不再)(?:官方|品牌|规格|其他|更多|补充)?.{0,8}(?:资料|信息|补充)/i;

  return proceedPattern.test(normalized)
    && (visibleEvidencePattern.test(normalized)
      || noMoreFactsPattern.test(normalized) && /图片|素材|可见|已确认/i.test(normalized));
}

function freePromptGroups(content: string) {
  const normalized = content.trim();
  if (!normalized) return [];
  const numberedSections = normalized
    .split(/(?=^\s*(?:#{1,6}\s*)?(?:\*{1,2}|__)?\s*(?:\u7b2c\s*\d+\s*(?:\u5c4f|\u9875|\u7ec4|\u6761|\u5f20|\u955c\u5934|\u5e27)|(?:screen|page|prompt|slide|shot|frame)\s*#?\s*\d+)\s*(?:[|\uff5c:：]|$))/im)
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

export function imageSkillFreePromptTitle(prompt: string, fallbackIndex: number) {
  const firstLine = prompt.split(/\r?\n/, 1)[0]?.trim() ?? '';
  const chineseHeading = firstLine.match(
    /^(?:\s*#{1,6}\s*)?(?:\*{1,2}|__)?\s*\u7b2c\s*(\d+)\s*(\u5c4f|\u9875|\u7ec4|\u6761|\u5f20|\u955c\u5934|\u5e27)\s*(?:[|\uff5c:：\-—]\s*)?(.*?)(?:\*{1,2}|__)?\s*$/i,
  );
  if (chineseHeading) {
    const detail = cleanNaturalLabel(chineseHeading[3] ?? '');
    return detail || `\u7b2c${chineseHeading[1]}${chineseHeading[2]}`;
  }

  const englishHeading = firstLine.match(
    /^(?:\s*#{1,6}\s*)?(?:\*{1,2}|__)?\s*(screen|page|prompt|slide|shot|frame)\s*#?\s*(\d+)\s*(?:[|\uff5c:：\-—]\s*)?(.*?)(?:\*{1,2}|__)?\s*$/i,
  );
  if (englishHeading) {
    const detail = cleanNaturalLabel(englishHeading[3] ?? '');
    return detail || `${englishHeading[1]} ${englishHeading[2]}`;
  }

  return `\u4efb\u52a1 ${fallbackIndex + 1}`;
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
      title: imageSkillFreePromptTitle(prompt, startIndex + index),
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
    const rawPrompts = Array.isArray(parsed.prompts) ? parsed.prompts : [];
    const promptItems = rawPrompts.filter((item): item is Record<string, unknown> => (
      Boolean(item && typeof item === 'object')
    ));
    const hasUsablePromptItems = promptItems.some((item) => (
      Boolean(String(item.prompt ?? '').trim())
      || Boolean(normalizeImageSkillExecutionSpec(item.execution ?? item.executionSpec))
    ));
    const stage: ImageSkillAssistantStage = rawStage === 'needs-input'
      || rawStage === 'needs_input'
      || !hasUsablePromptItems
      ? 'needs-input'
      : 'ready';
    const parsedPrompts = !hasUsablePromptItems
      ? []
      : parsePromptVariants(content, fallback, limit);
    const hasCompletePrompts = parsedPrompts.length > 0
      && parsedPrompts.every((item) => Boolean(item.prompt.trim()));
    const reply = typeof parsed.reply === 'string'
      ? parsed.reply.trim()
      : typeof parsed.assistantReply === 'string'
        ? parsed.assistantReply.trim()
        : '';
    const missingFields = assistantStringList(parsed.missingFields, 8);
    const quickReplies = assistantStringList(parsed.quickReplies, 6);
    return {
      reply,
      prompts: parsedPrompts,
      stage,
      imageFindings: assistantFindings(parsed.imageFindings),
      missingFields: missingFields.length
        ? missingFields
        : stage === 'needs-input'
          ? ['请补充当前 Skill 明确要求的必要信息']
          : [],
      quickReplies: quickReplies.length
        ? quickReplies
        : [],
      outputSpec: normalizeImageSkillOutputSpec(parsed.outputSpec),
      imageSummary: assistantImageSummary(parsed.imageSummary),
      hasCompletePrompts,
    };
  } catch {
    const natural = parseNaturalPromptResponse(content, fallback, limit);
    const promptCount = natural.prompts.length;
    const needsInput = natural.needsInput || promptCount === 0;
    const quickReplies = natural.quickReplies.length
      ? natural.quickReplies
      : [];
    return {
      reply: natural.reply,
      prompts: natural.prompts,
      stage: needsInput ? 'needs-input' : 'ready',
      imageFindings: natural.imageFindings,
      missingFields: natural.missingFields.length
        ? natural.missingFields
        : needsInput
          ? ['请补充当前 Skill 明确要求的必要信息']
          : [],
      quickReplies,
      outputSpec: promptCount > 0 ? {
        mode: promptCount > 1 ? 'sequence' : 'alternatives',
        unitLabel: natural.unitLabel,
        count: promptCount,
        countSource: 'assistant',
      } : undefined,
      imageSummary: natural.imageSummary,
      hasCompletePrompts: promptCount > 0,
    };
  }
}
