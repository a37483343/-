import { callLLM } from './index';
import type { CallLLMInput, CallLLMResult, ProviderConfig } from './types';

type LLMExecutor = (input: CallLLMInput) => Promise<CallLLMResult>;

function resultKind(result: CallLLMResult) {
  if (!result.raw || typeof result.raw !== 'object' || !('kind' in result.raw)) {
    return undefined;
  }
  return String(result.raw.kind);
}

export function isRetryableTextTransportFailure(result: CallLLMResult) {
  if (result.ok) return false;
  if (resultKind(result) === 'transport') return true;

  const message = result.error ?? '';
  return /failed to fetch|fetch failed|network\s*error|networkerror|load failed|econnreset|econnrefused|socket hang up|connection closed|gateway timeout|request failed with 50[234]/i.test(message);
}

export async function callLLMWithProviderFallback(
  input: CallLLMInput,
  fallbackProvider?: ProviderConfig,
  execute: LLMExecutor = callLLM,
) {
  const primaryResult = await execute(input);
  if (primaryResult.ok
    || input.signal?.aborted
    || !fallbackProvider
    || !isRetryableTextTransportFailure(primaryResult)) {
    return primaryResult;
  }

  const sameRoute = fallbackProvider.providerType === input.provider
    && fallbackProvider.baseUrl.trim() === input.baseUrl.trim()
    && fallbackProvider.model.trim() === input.model.trim();
  if (sameRoute) {
    return primaryResult;
  }

  return execute({
    ...input,
    provider: fallbackProvider.providerType,
    baseUrl: fallbackProvider.baseUrl,
    apiKey: fallbackProvider.apiKey,
    model: fallbackProvider.model,
    requestId: input.requestId ? `${input.requestId}:managed-fallback` : undefined,
  });
}
