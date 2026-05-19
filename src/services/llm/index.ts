import { callGemini, generateGeminiImage } from './gemini';
import { callOpenAICompatible } from './openaiCompatible';
import type { CallLLMInput, CallLLMResult } from './types';

export async function callLLM(input: CallLLMInput): Promise<CallLLMResult> {
  if (input.provider === 'gemini') {
    return callGemini(input);
  }

  return callOpenAICompatible(input);
}

export { generateGeminiImage };

export type {
  CallLLMInput,
  CallLLMResult,
  ConnectionStatus,
  GenerateImageInput,
  GenerateImageResult,
  LLMMessage,
  ProviderConfig,
  ProviderType,
} from './types';
