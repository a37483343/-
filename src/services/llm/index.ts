import { callOpenAICompatibleEmbeddings } from './embedding';
import { callGemini, generateGeminiImage } from './gemini';
import { generateOpenAIChatImage, generateOpenAIImage } from './openaiImage';
import { callOpenAICompatible } from './openaiCompatible';
import { callMiniMax } from './minimax';
import { callAnthropic } from './anthropic';
import type { CallLLMInput, CallLLMResult, EmbedTextsInput, EmbedTextsResult } from './types';

export async function callLLM(input: CallLLMInput): Promise<CallLLMResult> {
  if (input.provider === 'gemini') {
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

export type {
  CallLLMInput,
  CallLLMResult,
  ConnectionStatus,
  EmbedTextsInput,
  EmbedTextsResult,
  GenerateImageInput,
  GenerateImageResult,
  ImageGenerationSize,
  LLMImageAttachment,
  LLMMessage,
  ProviderConfig,
  ProviderType,
} from './types';
