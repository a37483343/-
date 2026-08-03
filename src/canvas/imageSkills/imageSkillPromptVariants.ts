import type { CanvasImageSkillConfig, CanvasImageSkillPromptVariant } from '../../types';
import {
  IMAGE_SKILL_PLATFORMS,
  IMAGE_SKILL_STYLES,
  compileImageSkillPrompt,
  type ImageSkillDefinition,
} from './imageSkillRegistry';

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

export function parsePromptVariants(
  content: string,
  fallback: CanvasImageSkillPromptVariant[],
): CanvasImageSkillPromptVariant[] {
  try {
    const parsed = JSON.parse(extractJsonObject(content)) as Record<string, unknown>;
    const prompts = Array.isArray(parsed.prompts) ? parsed.prompts : [];
    const timestamp = Date.now();
    const variants = prompts.slice(0, 4).flatMap((item, index) => {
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
    return variants.length >= 2 ? variants : fallback;
  } catch {
    return fallback;
  }
}

export function buildPromptVariantRequest(
  skill: ImageSkillDefinition,
  draft: CanvasImageSkillConfig,
) {
  const platform = IMAGE_SKILL_PLATFORMS.find((item) => item.id === draft.platform);
  const style = IMAGE_SKILL_STYLES.find((item) => item.id === draft.stylePreset);
  const requirements = draft.quickRequirements?.join('、') || '无额外要求';
  return [
    `请基于“${skill.title}”任务，为运营人员生成 3 个可以直接执行的图片生成 Prompt。`,
    `Skill 规则：${skill.instruction}`,
    `用户需求：${draft.brief.trim()}`,
    `投放平台：${platform?.label ?? '无'}`,
    `场景风格：${style?.label ?? '无'}`,
    `补充约束：${requirements}`,
    '',
    '三个方向必须有明确差异：稳妥转化、氛围质感、创意突破。',
    '必须完整保留 Skill 规则与用户明确提出的主体、品牌、文字和构图约束。',
    '每个 Prompt 必须自包含，不能引用“上一条”“同上”或其他方案。',
    '只返回 JSON，不要使用 Markdown。格式：',
    '{"prompts":[{"title":"方向名称","description":"20字内方向说明","prompt":"完整Prompt"}]}',
  ].join('\n');
}
