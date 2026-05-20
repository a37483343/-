import { callGemini, generateGeminiImage } from './gemini';
import { generateOpenAIImage } from './openaiImage';
import { callOpenAICompatible } from './openaiCompatible';
import { callMiniMax } from './minimax';
import type { CallLLMInput, CallLLMResult } from './types';

export async function callLLM(input: CallLLMInput): Promise<CallLLMResult> {
  if (input.provider === 'gemini') {
    return callGemini(input);
  }
  if (input.provider === 'minimax') {
    return callMiniMax(input);
  }

  return callOpenAICompatible(input);
}

export { generateGeminiImage, generateOpenAIImage };

export type {
  CallLLMInput,
  CallLLMResult,
  ConnectionStatus,
  GenerateImageInput,
  GenerateImageResult,
  ImageGenerationSize,
  LLMMessage,
  ProviderConfig,
  ProviderType,
} from './types';
