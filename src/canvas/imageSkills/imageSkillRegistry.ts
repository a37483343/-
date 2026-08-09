import { useMemo } from 'react';
import type {
  CanvasGenerationConfig,
  CanvasImageSkillConfig,
  CanvasImageSkillProductBatch,
} from '../../types';
import {
  getHiddenBundledImageSkillIds,
  getPublishedLocalImageSkills,
  useHiddenBundledImageSkillIds,
  usePublishedLocalImageSkills,
} from './imageSkillAuthoringStore';
import {
  MAX_IMAGE_SKILL_PLAN_COUNT,
  normalizeImageSkillOutputSpec,
} from './imageSkillOutputSpec';

export type ImageSkillCategory = 'ecommerce' | 'social' | 'brand' | 'creative' | 'general';

export type ImageSkillPlanSelectionMode = 'single' | 'multiple' | 'all-required';

export interface ImageSkillPlanPolicy {
  selectionMode: ImageSkillPlanSelectionMode;
  defaultSelection?: 'first' | 'all';
  maxSelections?: number;
}

export interface ImageSkillAssistantPolicy {
  visionRequired?: boolean;
  acceptedImageRoles?: Array<'product' | 'style' | 'scene'>;
  requiredFacts?: string[];
  optionalFacts?: string[];
  clarificationStrategy?: 'ask-if-missing' | 'confirm-before-run' | 'auto-run';
  solutionCount?: number;
  hidePromptFromOperator?: boolean;
}

export interface ImageSkillOutputPolicy {
  mode: 'auto' | 'alternatives' | 'sequence';
  unitLabel?: string;
  countMode?: 'auto' | 'fixed';
  defaultCount?: number;
  maxCount?: number;
}

export interface ImageSkillOption {
  id: string;
  label: string;
  prompt: string;
}

export interface ImageSkillDefinition {
  id: string;
  kind?: 'image-generate' | 'prompt-diagnosis';
  version: number;
  title: string;
  shortTitle: string;
  description: string;
  category: ImageSkillCategory;
  categoryLabel: string;
  icon: 'scene' | 'square' | 'cover' | 'variants' | 'resize' | 'detail' | 'brand' | 'creative' | 'conversation' | 'diagnosis' | 'skill';
  instruction: string;
  briefLabel: string;
  briefPlaceholder: string;
  defaultPlatform: string;
  defaultStylePreset: string;
  defaultAspectRatio: CanvasGenerationConfig['aspectRatio'];
  defaultImageSize: CanvasGenerationConfig['imageSize'];
  defaultCount: number;
  defaultOutput?: 'image' | 'none';
  referenceRecommended: boolean;
  coverAssetId?: string;
  planPolicy?: ImageSkillPlanPolicy;
  badge?: string;
  assistantPolicy?: ImageSkillAssistantPolicy;
  outputPolicy?: ImageSkillOutputPolicy;
}

export const IMAGE_SKILL_PLATFORMS: ImageSkillOption[] = [
  {
    id: 'xiaohongshu',
    label: '小红书',
    prompt: '适配小红书内容流，主体清晰，移动端缩略图中仍然具有辨识度，并保留自然呼吸感。',
  },
  {
    id: 'taobao',
    label: '淘宝主图',
    prompt: '适配电商主图，商品占据明确视觉中心，轮廓清晰，背景不干扰商品识别。',
  },
  {
    id: 'douyin',
    label: '抖音商城',
    prompt: '适配短视频商城封面，第一眼可识别商品，构图直接，避免重要内容贴近边缘。',
  },
  {
    id: 'none',
    label: '无',
    prompt: '',
  },
];

export const IMAGE_SKILL_STYLES: ImageSkillOption[] = [
  {
    id: 'forest-fresh',
    label: '森林清新',
    prompt: '自然森林色调，清新湿润的空气感，克制的植物元素和高级商业摄影光线。',
  },
  {
    id: 'minimal-studio',
    label: '极简棚拍',
    prompt: '极简商业棚拍，干净背景，受控柔光，材质与边缘准确，留白充足。',
  },
  {
    id: 'morning-light',
    label: '浴室晨光',
    prompt: '自然晨光从侧面进入，轻微水汽与生活方式氛围，画面干净而真实。',
  },
  {
    id: 'none',
    label: '无',
    prompt: '',
  },
];

export const IMAGE_SKILLS: ImageSkillDefinition[] = [
  {
    id: 'conversation-edit',
    kind: 'image-generate',
    version: 1,
    title: '对话改图',
    shortTitle: '改图',
    description: '基于上一版结果继续修改',
    category: 'creative',
    categoryLabel: '图片处理',
    icon: 'conversation',
    instruction: '基于当前选中的上一版结果继续修改图片。严格保留产品主体、包装结构、品牌标识、材质和构图关系，只按照本轮要求调整场景、光线、颜色或局部细节。',
    briefLabel: '这次想怎么改',
    briefPlaceholder: '例如：保留产品和构图，只把背景换成浅灰工作室，并让光线更柔和。',
    defaultPlatform: 'xiaohongshu',
    defaultStylePreset: 'minimal-studio',
    defaultAspectRatio: '3:4',
    defaultImageSize: '2K',
    defaultCount: 1,
    referenceRecommended: true,
    badge: '新增',
  },
  {
    id: 'prompt-diagnosis',
    kind: 'prompt-diagnosis',
    version: 1,
    title: 'Prompt 诊断',
    shortTitle: '诊断',
    description: '检查问题并给出可执行优化',
    category: 'creative',
    categoryLabel: '提示词',
    icon: 'diagnosis',
    instruction: '分析运营图片 Prompt 的任务目标、主体约束、构图、平台适配、文案安全区和模型可执行性，并输出带问题位置和修改动作的优化版本。',
    briefLabel: '待诊断 Prompt',
    briefPlaceholder: '粘贴现有 Prompt，或从当前生图任务自动带入。',
    defaultPlatform: 'xiaohongshu',
    defaultStylePreset: 'minimal-studio',
    defaultAspectRatio: '3:4',
    defaultImageSize: '2K',
    defaultCount: 1,
    referenceRecommended: false,
    badge: '分析型',
  },
  {
    id: 'product-scene',
    kind: 'image-generate',
    version: 1,
    title: '商品场景图',
    shortTitle: '场景',
    description: '商品融入指定氛围',
    category: 'ecommerce',
    categoryLabel: '电商',
    icon: 'scene',
    instruction: '生成一张可直接用于运营投放的商品场景主图。优先保持参考商品的外形、材质、包装结构、颜色、Logo 与标签位置，不得擅自重设计商品。',
    briefLabel: '补充要求',
    briefPlaceholder: '例如：深绿色森林氛围，产品主体清晰，不添加多余文字。',
    defaultPlatform: 'xiaohongshu',
    defaultStylePreset: 'forest-fresh',
    defaultAspectRatio: '3:4',
    defaultImageSize: '2K',
    defaultCount: 4,
    referenceRecommended: true,
    planPolicy: { selectionMode: 'multiple', defaultSelection: 'first', maxSelections: 4 },
    assistantPolicy: {
      visionRequired: true,
      acceptedImageRoles: ['product', 'style', 'scene'],
      requiredFacts: ['\u5546\u54c1\u4e3b\u4f53\u4e0e\u5fc5\u987b\u4fdd\u7559\u7684\u7279\u5f81', '\u6295\u653e\u5e73\u53f0\u6216\u4f7f\u7528\u573a\u666f', '\u671f\u671b\u7684\u89c6\u89c9\u6c1b\u56f4'],
      optionalFacts: ['\u753b\u9762\u91cd\u70b9', '\u6587\u5b57\u8981\u6c42', '\u7981\u6b62\u51fa\u73b0\u7684\u5143\u7d20'],
      clarificationStrategy: 'ask-if-missing',
      solutionCount: 3,
      hidePromptFromOperator: true,
    },
    badge: '推荐',
  },
  {
    id: 'white-background',
    version: 1,
    title: '白底主图',
    shortTitle: '白底',
    description: '平台规范商品主图',
    category: 'ecommerce',
    categoryLabel: '电商',
    icon: 'square',
    instruction: '生成规范商品主图。使用纯净白色或非常浅的中性背景，保持商品轮廓、包装文字和真实比例，使用克制自然的接触阴影，不添加无关道具。',
    briefLabel: '商品展示要求',
    briefPlaceholder: '例如：瓶身正面朝向镜头，完整保留标签，阴影轻微。',
    defaultPlatform: 'taobao',
    defaultStylePreset: 'minimal-studio',
    defaultAspectRatio: '1:1',
    defaultImageSize: '2K',
    defaultCount: 4,
    referenceRecommended: true,
    planPolicy: { selectionMode: 'multiple', defaultSelection: 'first', maxSelections: 4 },
  },
  {
    id: 'social-cover',
    version: 1,
    title: '社媒封面',
    shortTitle: '封面',
    description: '小红书与短视频封面',
    category: 'social',
    categoryLabel: '社媒',
    icon: 'cover',
    instruction: '生成高点击率但不过度营销的社交媒体封面。主体在移动端清晰可见，构图有明确焦点，并为后续叠加标题预留安全留白；除非业务要求明确，否则不要直接生成文字。',
    briefLabel: '封面主题',
    briefPlaceholder: '例如：夏季清新上新，画面有轻盈水汽与自然留白。',
    defaultPlatform: 'xiaohongshu',
    defaultStylePreset: 'morning-light',
    defaultAspectRatio: '3:4',
    defaultImageSize: '2K',
    defaultCount: 4,
    referenceRecommended: false,
    planPolicy: { selectionMode: 'multiple', defaultSelection: 'first', maxSelections: 4 },
    badge: '高频',
  },
  {
    id: 'reference-variants',
    version: 1,
    title: '同款延展',
    shortTitle: '延展',
    description: '保持主体批量变体',
    category: 'brand',
    categoryLabel: '品牌',
    icon: 'variants',
    instruction: '基于参考图生成同一主体的系列化变体。严格保持主体身份、包装、比例、材质和品牌识别，只改变环境、镜头或氛围，不增加新的商品版本。',
    briefLabel: '延展方向',
    briefPlaceholder: '例如：保持商品不变，生成三种适合夏季推广的自然场景。',
    defaultPlatform: 'xiaohongshu',
    defaultStylePreset: 'forest-fresh',
    defaultAspectRatio: '3:4',
    defaultImageSize: '2K',
    defaultCount: 4,
    referenceRecommended: true,
    planPolicy: { selectionMode: 'multiple', defaultSelection: 'all', maxSelections: 4 },
  },
  {
    id: 'size-adapt',
    version: 1,
    title: '尺寸适配',
    shortTitle: '尺寸',
    description: '扩图并适配平台比例',
    category: 'creative',
    categoryLabel: '图像处理',
    icon: 'resize',
    instruction: '将参考画面自然扩展到目标比例。保持原主体、透视、光线和关键视觉不变，只补全画面边缘，禁止拉伸、重复主体或添加无关元素。',
    briefLabel: '扩图要求',
    briefPlaceholder: '例如：向上下自然扩展背景，主体位置保持不变。',
    defaultPlatform: 'douyin',
    defaultStylePreset: 'minimal-studio',
    defaultAspectRatio: '9:16',
    defaultImageSize: '2K',
    defaultCount: 2,
    referenceRecommended: true,
  },
  {
    id: 'product-detail',
    version: 1,
    title: '详情页卖点图',
    shortTitle: '详情',
    description: '突出材质与核心卖点',
    category: 'ecommerce',
    categoryLabel: '电商',
    icon: 'detail',
    instruction: '生成电商详情页中的单屏卖点视觉。使用局部特写、材质细节和明确的产品层级表达一个核心卖点，并预留文案区域，不直接生成不可靠的小字。',
    briefLabel: '本屏卖点',
    briefPlaceholder: '例如：突出磨砂玻璃材质和细腻喷头结构。',
    defaultPlatform: 'taobao',
    defaultStylePreset: 'minimal-studio',
    defaultAspectRatio: '3:4',
    defaultImageSize: '2K',
    defaultCount: 2,
    referenceRecommended: true,
    planPolicy: { selectionMode: 'multiple', defaultSelection: 'first', maxSelections: 4 },
    badge: '新',
  },
  {
    id: 'brand-series',
    version: 1,
    title: '品牌系列图',
    shortTitle: '系列',
    description: '统一风格生成整组素材',
    category: 'brand',
    categoryLabel: '品牌',
    icon: 'brand',
    instruction: '生成具有统一品牌视觉语言的一组图片。保持色彩、光线、镜头语言和构图节奏一致，同时让每张图具有可区分的场景重点。',
    briefLabel: '品牌视觉要求',
    briefPlaceholder: '例如：克制、自然、高级，统一深绿与银灰色调。',
    defaultPlatform: 'xiaohongshu',
    defaultStylePreset: 'forest-fresh',
    defaultAspectRatio: '3:4',
    defaultImageSize: '2K',
    defaultCount: 4,
    referenceRecommended: true,
    planPolicy: { selectionMode: 'multiple', defaultSelection: 'all', maxSelections: 4 },
  },
  {
    id: 'creative-poster',
    version: 1,
    title: '创意海报底图',
    shortTitle: '海报',
    description: '生成可排版的视觉底图',
    category: 'creative',
    categoryLabel: '创意',
    icon: 'creative',
    instruction: '生成适合继续排版的商业海报底图。画面具有明确焦点和空间层级，保留可用文字留白，不直接生成标题、Logo 或无关装饰文字。',
    briefLabel: '海报主题',
    briefPlaceholder: '例如：夏季新品发布，冷调水面反光，右上方留标题区。',
    defaultPlatform: 'douyin',
    defaultStylePreset: 'morning-light',
    defaultAspectRatio: '9:16',
    defaultImageSize: '2K',
    defaultCount: 4,
    referenceRecommended: false,
    planPolicy: { selectionMode: 'multiple', defaultSelection: 'first', maxSelections: 4 },
  },
];

/**
 * A fixed internal definition for the operator-facing "none / free generate"
 * option. It is deliberately excluded from IMAGE_SKILLS so it cannot be
 * pinned, edited or removed like a published Skill.
 */
export const FREE_GENERATE_IMAGE_SKILL: ImageSkillDefinition = {
  id: 'free-generate',
  kind: 'image-generate',
  version: 1,
  title: '\u81ea\u7531\u751f\u56fe',
  shortTitle: '\u81ea\u7531',
  description: '\u57fa\u4e8e\u53c2\u8003\u56fe\u548c\u591a\u7ec4\u63d0\u793a\u8bcd\u5e76\u53d1\u51fa\u56fe',
  category: 'general',
  categoryLabel: '\u901a\u7528',
  icon: 'creative',
  instruction: 'Treat every operator message as an independent image-generation direction. Preserve the intent of each direction, use the attached reference images, and do not invent additional creative directions that the operator did not ask for.',
  briefLabel: '\u81ea\u7531\u63d0\u793a\u8bcd',
  briefPlaceholder: '\u6bcf\u6b21\u53d1\u9001\u4e00\u7ec4\u63d0\u793a\u8bcd\uff0cAI \u4f1a\u4e3a\u5176\u51c6\u5907\u72ec\u7acb\u751f\u56fe\u4efb\u52a1',
  defaultPlatform: 'none',
  defaultStylePreset: 'none',
  defaultAspectRatio: '1:1',
  defaultImageSize: '2K',
  defaultCount: 1,
  defaultOutput: 'image',
  referenceRecommended: true,
  planPolicy: { selectionMode: 'multiple', defaultSelection: 'all', maxSelections: MAX_IMAGE_SKILL_PLAN_COUNT },
  assistantPolicy: {
    acceptedImageRoles: ['product', 'style', 'scene'],
    clarificationStrategy: 'ask-if-missing',
    solutionCount: 1,
    hidePromptFromOperator: true,
  },
  outputPolicy: { mode: 'alternatives', unitLabel: '\u7ec4', countMode: 'auto', defaultCount: 1 },
};

export const DEFAULT_IMAGE_SKILL_ID = 'product-scene';
export const IMAGE_SKILL_QUICK_REQUIREMENTS = [
  '保持包装文字',
  '不要多余道具',
  '预留文案区',
] as const;
export const DEFAULT_PINNED_IMAGE_SKILL_IDS = [
  'product-scene',
  'conversation-edit',
  'prompt-diagnosis',
];

export function mergeImageSkillDefinitions(
  localSkills: ImageSkillDefinition[] = getPublishedLocalImageSkills(),
  hiddenBundledSkillIds: string[] = getHiddenBundledImageSkillIds(),
) {
  const hiddenIds = new Set(hiddenBundledSkillIds);
  const merged = new Map(
    IMAGE_SKILLS
      .filter((skill) => !hiddenIds.has(skill.id))
      .map((skill) => [skill.id, skill]),
  );
  localSkills.forEach((skill) => {
    if (!hiddenIds.has(skill.id)) merged.set(skill.id, skill);
  });
  return Array.from(merged.values());
}

export function getAvailableImageSkills() {
  return mergeImageSkillDefinitions();
}

export function useAvailableImageSkills() {
  const localSkills = usePublishedLocalImageSkills();
  const hiddenBundledSkillIds = useHiddenBundledImageSkillIds();
  return useMemo(
    () => mergeImageSkillDefinitions(localSkills, hiddenBundledSkillIds),
    [hiddenBundledSkillIds, localSkills],
  );
}

export function findImageSkill(skillId?: string) {
  if (skillId === FREE_GENERATE_IMAGE_SKILL.id) return FREE_GENERATE_IMAGE_SKILL;
  return getAvailableImageSkills().find((skill) => skill.id === skillId);
}

export function resolveImageSkill(skillId?: string) {
  return findImageSkill(skillId) ?? getAvailableImageSkills()[0];
}

export function createDefaultImageSkillConfig(
  skillId = DEFAULT_IMAGE_SKILL_ID,
  brief = '',
): CanvasImageSkillConfig {
  const skill = resolveImageSkill(skillId);
  return {
    skillId: skill.id,
    skillVersion: skill.version,
    platform: skill.defaultOutput === 'none' ? 'none' : skill.defaultPlatform,
    stylePreset: skill.defaultOutput === 'none' ? 'none' : skill.defaultStylePreset,
    brief,
    desiredPromptCount: skill.assistantPolicy?.solutionCount ?? 3,
    desiredPromptCountMode: 'auto',
    generationConcurrency: 2,
  };
}

export function normalizeCanvasImageSkillConfig(value: unknown): CanvasImageSkillConfig | undefined {
  if (!value || typeof value !== 'object') {
    return undefined;
  }
  const source = value as Partial<CanvasImageSkillConfig>;
  const skillId = typeof source.skillId === 'string' && source.skillId.trim()
    ? source.skillId.trim()
    : DEFAULT_IMAGE_SKILL_ID;
  const skill = resolveImageSkill(skillId);
  const referenceSlots: NonNullable<CanvasImageSkillConfig['referenceSlots']> = {};
  if (source.referenceSlots && typeof source.referenceSlots === 'object') {
    (['product', 'style', 'scene'] as const).forEach((role) => {
      const assetId = source.referenceSlots?.[role];
      if (typeof assetId === 'string' && assetId.trim()) {
        referenceSlots[role] = assetId.trim();
      }
    });
  }
  const quickRequirements = Array.isArray(source.quickRequirements)
    ? Array.from(new Set(source.quickRequirements.filter((item): item is string => (
      typeof item === 'string' && Boolean(item.trim())
    )).map((item) => item.trim()))).slice(0, 8)
    : undefined;
  const promptVariants = Array.isArray(source.promptVariants)
    ? source.promptVariants.flatMap((item, index) => {
      if (!item || typeof item !== 'object') return [];
      const variant = item as unknown as Record<string, unknown>;
      const prompt = typeof variant.prompt === 'string' ? variant.prompt.trim() : '';
      if (!prompt) return [];
      return [{
        id: typeof variant.id === 'string' && variant.id.trim()
          ? variant.id.trim()
          : `prompt-variant-${index + 1}`,
        title: typeof variant.title === 'string' && variant.title.trim()
          ? variant.title.trim()
          : `方案 ${index + 1}`,
        ...(typeof variant.description === 'string' && variant.description.trim()
          ? { description: variant.description.trim() }
          : {}),
        prompt,
        selected: variant.selected !== false,
        ...(Array.isArray(variant.referenceAssetIds)
          ? {
            referenceAssetIds: Array.from(new Set(variant.referenceAssetIds.filter((assetId): assetId is string => (
              typeof assetId === 'string' && Boolean(assetId.trim())
            )))).slice(0, 6),
          }
          : {}),
      }];
    }).slice(0, MAX_IMAGE_SKILL_PLAN_COUNT)
    : undefined;
  const rawConversation = source.conversation && typeof source.conversation === 'object'
    ? source.conversation as unknown as Record<string, unknown>
    : undefined;
  const conversationMessages = rawConversation && Array.isArray(rawConversation.messages)
    ? rawConversation.messages.flatMap((message, index) => {
      if (!message || typeof message !== 'object') return [];
      const item = message as Record<string, unknown>;
      const content = typeof item.content === 'string' ? item.content.trim() : '';
      const role = item.role === 'assistant' ? 'assistant' : item.role === 'user' ? 'user' : undefined;
      const assetIds = Array.isArray(item.assetIds)
        ? item.assetIds.filter((assetId): assetId is string => typeof assetId === 'string' && Boolean(assetId.trim())).slice(0, 6)
        : [];
      const quickReplies = Array.isArray(item.quickReplies)
        ? item.quickReplies.filter((reply): reply is string => typeof reply === 'string' && Boolean(reply.trim())).slice(0, 6)
        : [];
      const findings = Array.isArray(item.findings)
        ? item.findings.filter((finding): finding is string => typeof finding === 'string' && Boolean(finding.trim())).slice(0, 8)
        : [];
      const missingFields = Array.isArray(item.missingFields)
        ? item.missingFields.filter((field): field is string => typeof field === 'string' && Boolean(field.trim())).slice(0, 8)
        : [];
      const rawImageSummary = item.imageSummary && typeof item.imageSummary === 'object'
        ? item.imageSummary as Record<string, unknown>
        : undefined;
      const imageSummaryTitle = typeof rawImageSummary?.title === 'string' ? rawImageSummary.title.trim() : '';
      const imageSummarySubtitle = typeof rawImageSummary?.subtitle === 'string' ? rawImageSummary.subtitle.trim() : '';
      const status = item.status === 'analyzing'
        || item.status === 'needs-input'
        || item.status === 'ready'
        || item.status === 'error'
        ? item.status
        : undefined;
      if (!content || !role) return [];
      return [{
        id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `skill-message-${index + 1}`,
        role,
        content: content.slice(0, 8000),
        createdAt: typeof item.createdAt === 'string' && item.createdAt.trim()
          ? item.createdAt
          : new Date(0).toISOString(),
        ...(assetIds.length ? { assetIds } : {}),
        ...(quickReplies.length ? { quickReplies } : {}),
        ...(status ? { status } : {}),
        ...(findings.length ? { findings } : {}),
        ...(missingFields.length ? { missingFields } : {}),
        ...(imageSummaryTitle ? {
          imageSummary: {
            title: imageSummaryTitle.slice(0, 120),
            ...(imageSummarySubtitle ? { subtitle: imageSummarySubtitle.slice(0, 180) } : {}),
          },
        } : {}),
      }];
    }).slice(-48) as NonNullable<CanvasImageSkillConfig['conversation']>['messages']
    : [];
  const conversation = rawConversation && conversationMessages.length
    ? {
        id: typeof rawConversation.id === 'string' && rawConversation.id.trim()
          ? rawConversation.id.trim()
          : `skill-conversation-${skillId}`,
        messages: conversationMessages,
        updatedAt: typeof rawConversation.updatedAt === 'string' && rawConversation.updatedAt.trim()
          ? rawConversation.updatedAt
          : conversationMessages[conversationMessages.length - 1].createdAt,
      }
    : undefined;
  const desiredPromptCount = Number.isFinite(source.desiredPromptCount)
    ? Math.min(MAX_IMAGE_SKILL_PLAN_COUNT, Math.max(1, Math.round(source.desiredPromptCount as number)))
    : undefined;
  const desiredPromptCountMode = source.desiredPromptCountMode === 'manual'
    ? 'manual'
    : source.desiredPromptCountMode === 'auto'
      ? 'auto'
      : undefined;
  const outputSpec = normalizeImageSkillOutputSpec(source.outputSpec);
  const generationConcurrency = Number.isFinite(source.generationConcurrency)
    ? Math.min(
      MAX_IMAGE_SKILL_PLAN_COUNT,
      Math.max(1, Math.round(source.generationConcurrency as number)),
    )
    : undefined;
  const productBatches = Array.isArray(source.productBatches)
    ? source.productBatches.flatMap((rawBatch): CanvasImageSkillProductBatch[] => {
      if (!rawBatch || typeof rawBatch !== 'object') return [];
      const batch = rawBatch as unknown as Record<string, unknown>;
      const rawDraft = batch.draft;
      if (!rawDraft || typeof rawDraft !== 'object') return [];
      const draftSource = { ...(rawDraft as Record<string, unknown>) };
      delete draftSource.productBatches;
      delete draftSource.activeProductBatchId;
      const draft = normalizeCanvasImageSkillConfig(draftSource);
      if (!draft) return [];
      const id = typeof batch.id === 'string' && batch.id.trim()
        ? batch.id.trim()
        : `product-batch-${Math.random().toString(36).slice(2, 9)}`;
      const title = typeof batch.title === 'string' && batch.title.trim()
        ? batch.title.trim().slice(0, 120)
        : '未命名产品草稿';
      const referenceAssetIds = Array.isArray(batch.referenceAssetIds)
        ? Array.from(new Set(batch.referenceAssetIds.filter((assetId): assetId is string => (
          typeof assetId === 'string' && Boolean(assetId.trim())
        )))).slice(0, 6)
        : [];
      const createdAt = typeof batch.createdAt === 'string' && batch.createdAt.trim()
        ? batch.createdAt
        : new Date(0).toISOString();
      const updatedAt = typeof batch.updatedAt === 'string' && batch.updatedAt.trim()
        ? batch.updatedAt
        : createdAt;
      const rawGeneration = batch.generation;
      const generationRecord = rawGeneration && typeof rawGeneration === 'object'
        ? rawGeneration as Record<string, unknown>
        : undefined;
      const validModes = ['image', 'video', 'audio', 'text', 'agent'] as const;
      const mode = generationRecord && validModes.includes(generationRecord.mode as typeof validModes[number])
        ? generationRecord.mode as CanvasGenerationConfig['mode']
        : undefined;
      const generation = generationRecord && mode && typeof generationRecord.providerId === 'string'
        && typeof generationRecord.model === 'string'
        && typeof generationRecord.aspectRatio === 'string'
        && typeof generationRecord.imageSize === 'string'
        && typeof generationRecord.count === 'number'
        && typeof generationRecord.strength === 'number'
        ? {
          mode,
          providerId: generationRecord.providerId,
          model: generationRecord.model,
          aspectRatio: generationRecord.aspectRatio as CanvasGenerationConfig['aspectRatio'],
          imageSize: generationRecord.imageSize as CanvasGenerationConfig['imageSize'],
          count: Math.max(1, Math.round(generationRecord.count)),
          strength: Math.max(0, Math.min(100, Math.round(generationRecord.strength))),
        }
        : undefined;
      return [{
        id,
        title,
        ...(typeof batch.productAssetId === 'string' && batch.productAssetId.trim()
          ? { productAssetId: batch.productAssetId.trim() }
          : {}),
        referenceAssetIds,
        createdAt,
        updatedAt,
        draft,
        ...(generation ? { generation } : {}),
      }];
    }).slice(0, 20)
    : undefined;
  const activeProductBatchId = typeof source.activeProductBatchId === 'string'
    && productBatches?.some((batch) => batch.id === source.activeProductBatchId)
    ? source.activeProductBatchId
    : productBatches?.[0]?.id;

  return {
    skillId,
    skillVersion: Number.isFinite(source.skillVersion)
      ? Math.max(1, Math.round(source.skillVersion as number))
      : skill.version,
    platform: typeof source.platform === 'string' && source.platform.trim()
      ? source.platform.trim()
      : skill.defaultPlatform,
    stylePreset: typeof source.stylePreset === 'string' && source.stylePreset.trim()
      ? source.stylePreset.trim()
      : skill.defaultStylePreset,
    brief: typeof source.brief === 'string' ? source.brief : '',
    ...(Object.keys(referenceSlots).length ? { referenceSlots } : {}),
    ...(quickRequirements?.length ? { quickRequirements } : {}),
    ...(conversation ? { conversation } : {}),
    ...(desiredPromptCount ? { desiredPromptCount } : {}),
    ...(desiredPromptCountMode ? { desiredPromptCountMode } : {}),
    ...(outputSpec ? { outputSpec } : {}),
    ...(generationConcurrency ? { generationConcurrency } : {}),
    ...(promptVariants?.length ? { promptVariants } : {}),
    ...(productBatches?.length ? { productBatches } : {}),
    ...(activeProductBatchId ? { activeProductBatchId } : {}),
  };
}

export function compileImageSkillPrompt(
  config: CanvasImageSkillConfig,
  fallbackPrompt = '',
) {
  const skill = resolveImageSkill(config.skillId);
  const platform = IMAGE_SKILL_PLATFORMS.find((option) => option.id === config.platform && option.prompt.trim());
  const style = IMAGE_SKILL_STYLES.find((option) => option.id === config.stylePreset && option.prompt.trim());
  const brief = config.brief.trim() || fallbackPrompt.trim();
  const quickRequirements = config.quickRequirements
    ?.map((item) => item.trim())
    .filter(Boolean);

  return [
    `[运营生图技能：${skill.title} v${config.skillVersion}]`,
    skill.instruction,
    platform ? `投放要求：${platform.prompt}` : '',
    style ? `视觉风格：${style.prompt}` : '',
    brief ? `本次业务要求：${brief}` : '',
    quickRequirements?.length ? `补充约束：${quickRequirements.join('；')}。` : '',
    '输出要求：画面完整、主体清晰、无水印、无无关文字，不展示操作界面或生成参数。',
  ].filter(Boolean).join('\n');
}

export function suggestImageSkillBrief(config: CanvasImageSkillConfig) {
  const skill = resolveImageSkill(config.skillId);
  const platform = IMAGE_SKILL_PLATFORMS.find((option) => option.id === config.platform && option.prompt.trim());
  const style = IMAGE_SKILL_STYLES.find((option) => option.id === config.stylePreset && option.prompt.trim());

  return [
    `制作${skill.title}`,
    platform ? `适配${platform.label}` : '',
    style ? `采用${style.label}风格` : '',
    skill.referenceRecommended ? '保持商品外形、材质、包装结构和标签位置一致' : '主体清晰、构图重点明确',
    '画面简洁，可直接用于运营投放',
  ].filter(Boolean).join('，') + '。';
}

export function normalizePinnedImageSkillIds(value: unknown) {
  if (!Array.isArray(value)) {
    return [...DEFAULT_PINNED_IMAGE_SKILL_IDS];
  }
  const knownIds = new Set(getAvailableImageSkills().map((skill) => skill.id));
  return Array.from(new Set(value.filter((item): item is string => (
    typeof item === 'string' && knownIds.has(item)
  ))));
}
