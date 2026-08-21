import { callOpenAICompatibleEmbeddings } from './embedding';
import { callGemini, generateGeminiImage } from './gemini';
import { generateOpenAIChatImage, generateOpenAIImage } from './openaiImage';
import { callOpenAICompatible } from './openaiCompatible';
import { callMiniMax } from './minimax';
import { callAnthropic } from './anthropic';
import type { CallLLMInput, CallLLMResult, EmbedTextsInput, EmbedTextsResult } from './types';

function isNativeGeminiBaseUrl(baseUrl: string) {
  const cleanBaseUrl = baseUrl.trim();
  if (!cleanBaseUrl || cleanBaseUrl.startsWith('/__gemini')) {
    return true;
  }

  try {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
    const url = new URL(cleanBaseUrl, origin);
    return url.hostname.toLowerCase() === 'generativelanguage.googleapis.com';
  } catch {
    return false;
  }
}

function isLikelyMissingOpenAICompatibleChatRoute(error?: string) {
  return Boolean(error && /(HTTP\s+(404|405|501)|not found|method not allowed|cannot\s+post|unsupported.+route|unsupported.+endpoint)/i.test(error));
}

export async function callLLM(input: CallLLMInput): Promise<CallLLMResult> {
  if (input.provider === 'gemini') {
    if (!isNativeGeminiBaseUrl(input.baseUrl)) {
      const compatibleResult = await callOpenAICompatible(input);
      if (compatibleResult.ok || !isLikelyMissingOpenAICompatibleChatRoute(compatibleResult.error)) {
        return compatibleResult;
      }
    }
    return callGemini(input);
  }
  if (input.provider === 'anthropic') {
    return callAnthropic(input);
  }
  if (input.provider === 'minimax') {
    return callMiniMax(input);
  }

  return callOpenAICompatible(input);
}

export async function embedTexts(input: EmbedTextsInput): Promise<EmbedTextsResult> {
  if (input.provider === 'gemini' || input.provider === 'anthropic' || input.provider === 'minimax') {
    return { ok: false, error: `${input.provider} embeddings are not configured in this vector MVP.` };
  }

  return callOpenAICompatibleEmbeddings(input);
}

export { generateGeminiImage, generateOpenAIChatImage, generateOpenAIImage };
export {
  OPENAI_IMAGE_DEFAULT_MODEL,
  OPENAI_IMAGE_MODEL_2K,
  OPENAI_IMAGE_MODEL_4K,
  OPENAI_IMAGE_MODEL_LEGACY,
  OPENAI_IMAGE_MODELS,
  canonicalOpenAIImageModel,
  isOpenAIImageModel,
  normalizeOpenAIImageModel,
  openAIImageSizeForModel,
  openAIImageModelForSize,
  openAIImageGenerationSizeParam,
  openAIImageModelLabel,
  resolveOpenAIImageGenerationDimensions,
  resolveOpenAIImageGenerationInputDimensions,
} from './openaiImageModels';
export {
  discoveredModelIdsForCapability,
  fetchProviderModels,
  isPrimaryImageGenerationModel,
  mergeModelLists,
  modelMatchesCapability,
  primaryImageModelIds,
} from './modelDiscovery';

export type {
  CallLLMInput,
  CallLLMResult,
  ConnectionStatus,
  DiscoveredModel,
  EmbedTextsInput,
  EmbedTextsResult,
  GenerateImageInput,
  GenerateImageResult,
  ImageGenerationRequestProtocol,
  ImageGenerationSize,
  LLMImageAttachment,
  LLMMessage,
  ModelCapability,
  ProviderConfig,
  ProviderType,
} from './types';
