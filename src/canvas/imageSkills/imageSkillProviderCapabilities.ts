import type {
  CanvasImageSkillPromptVariant,
  ImageProviderConfig,
} from '../../types';
import { isOpenAIImageModel } from '../../services/llm/openaiImageModels';
import type { ImageSkillDefinition } from './imageSkillRegistry';

export interface ImageSkillProviderCapabilities {
  referenceImages: boolean;
  imageEditing: boolean;
  chineseText: boolean;
  exactAspectRatio: boolean;
  inferred: boolean;
}

function recognizedImageModel(model?: string) {
  const normalized = (model ?? '').trim().toLowerCase();
  const compact = normalized.replace(/[\s_-]+/g, '');
  return isOpenAIImageModel(normalized)
    || compact.includes('gptimage2')
    || compact.includes('gptimage22k')
    || compact.includes('gptimage24k')
    || compact.includes('gemini')
    || compact.includes('nanobanana');
}

function candidateImageModels(
  provider: ImageProviderConfig | undefined,
  model?: string,
) {
  const models = [
    model,
    provider?.model,
  ];
  if (provider?.modelRoutes) {
    const route = model ? provider.modelRoutes[model] : undefined;
    if (route?.upstreamModelId) {
      models.push(route.upstreamModelId);
    }
    Object.entries(provider.modelRoutes).forEach(([catalogModel, candidateRoute]) => {
      if (
        catalogModel === model ||
        candidateRoute.upstreamModelId === model ||
        candidateRoute.upstreamModelId === provider?.model
      ) {
        models.push(catalogModel, candidateRoute.upstreamModelId);
      }
    });
  }
  return models.filter(Boolean) as string[];
}

export function getImageSkillProviderCapabilities(
  providerId: string | undefined,
  provider: ImageProviderConfig | undefined,
  model?: string,
): ImageSkillProviderCapabilities {
  const codexNative = providerId === 'codex-sidecar';
  const knownModel = codexNative
    || provider?.type === 'gemini'
    || candidateImageModels(provider, model).some(recognizedImageModel);
  const declared = provider?.capabilities;
  return {
    referenceImages: declared?.referenceImages ?? knownModel,
    imageEditing: declared?.imageEditing ?? knownModel,
    chineseText: declared?.chineseText ?? knownModel,
    exactAspectRatio: declared?.exactAspectRatio ?? knownModel,
    inferred: !declared,
  };
}

function structuredVisibleText(variants: CanvasImageSkillPromptVariant[]) {
  return variants.flatMap((variant) => [
    variant.executionSpec?.headline,
    variant.executionSpec?.subtitle,
    variant.executionSpec?.badge,
  ]).filter(Boolean).join('\n');
}

export function validateImageSkillProviderCapabilities(input: {
  skill: ImageSkillDefinition;
  variants: CanvasImageSkillPromptVariant[];
  providerId?: string;
  provider?: ImageProviderConfig;
  model?: string;
  referenceCount: number;
}) {
  const capabilities = getImageSkillProviderCapabilities(input.providerId, input.provider, input.model);
  if (input.skill.assistantPolicy?.visionRequired && input.referenceCount < 1) {
    return `“${input.skill.title}”需要参考图，请先上传产品或主体图片。`;
  }
  if (input.referenceCount > 0 && !capabilities.referenceImages) {
    return `当前图片模型“${input.model || input.provider?.model || '未选择'}”未声明参考图能力。请切换到支持参考图的图片模型，或在 Provider 中明确配置能力。`;
  }
  const requiresImageEditing = input.referenceCount > 0 && input.variants.some((variant) => (
    Boolean(variant.executionSpec?.preservationRules?.length)
  ));
  if (requiresImageEditing && !capabilities.imageEditing) {
    return `当前图片模型“${input.model || input.provider?.model || '未选择'}”未声明图片编辑能力，无法保证按参考图还原主体。`;
  }
  if (/[㐀-鿿]/u.test(structuredVisibleText(input.variants)) && !capabilities.chineseText) {
    return `当前图片模型“${input.model || input.provider?.model || '未选择'}”未声明中文文字生成能力，无法执行方案中的中文标题。`;
  }
  if (!capabilities.exactAspectRatio) {
    return `当前图片模型“${input.model || input.provider?.model || '未选择'}”未声明画幅控制能力，请切换模型后再生成。`;
  }
  return undefined;
}
