import { callLLM, type ProviderType } from '../../../../services/llm';
import { providerTypeLabel, PROVIDER_META, useApiStore } from '../../../../store/apiStore';
import type { ImageProviderConfig } from '../../../../types';

export const DEFAULT_TEST_PROMPT = '你好，请用一句话回复连接成功。';
export const IMAGE_MODEL_PATTERN = /(image|qwen-image|gpt-image|imagen|dall-e|midjourney|seedream|gimage|flux)/i;
export const TEXT_PROVIDER_CONCURRENCY_RETRY_DELAY_MS = 1400;
export const providerTypes = ['anthropic', 'gemini', 'openai-compatible', 'deepseek', 'qwen', 'modelscope'] as const satisfies readonly ProviderType[];

export const providerTypeSiteNames: Record<ProviderType, string> = {
  'openai-compatible': 'OpenAI',
  deepseek: 'DeepSeek',
  glm: 'Zhipu AI',
  gemini: 'Google Gemini',
  anthropic: 'Claude',
  qwen: 'Alibaba Bailian',
  modelscope: 'ModelScope',
  kimi: 'Moonshot Kimi',
  minimax: 'MiniMax',
  custom: '',
};

function sleep(ms: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}

export function isTextProviderConcurrencyLimit(error?: string) {
  return Boolean(error && /(concurrency limit exceeded|too many concurrent|too many requests|rate limit|request failed with 429)/i.test(error));
}

export function normalizeTextProviderError(error?: string) {
  const cleanError = error?.trim();
  if (isTextProviderConcurrencyLimit(cleanError)) {
    return '当前接口并发额度已满。已阻止重复请求并自动重试一次，请稍后再试或切换 API Profile。';
  }
  return cleanError || '请求失败，请检查 API 配置。';
}

export async function callLLMWithConcurrencyRetry(input: Parameters<typeof callLLM>[0]) {
  const firstResult = await callLLM(input);
  if (firstResult.ok || !isTextProviderConcurrencyLimit(firstResult.error)) {
    return firstResult;
  }

  await sleep(TEXT_PROVIDER_CONCURRENCY_RETRY_DELAY_MS);
  return callLLM(input);
}

export function isSelectableProviderType(providerType: ProviderType): providerType is (typeof providerTypes)[number] {
  return (providerTypes as readonly ProviderType[]).includes(providerType);
}

export function isImageProviderReady(provider: ImageProviderConfig) {
  return Boolean(
    provider.baseUrl.trim() &&
      provider.apiKey.trim() &&
      provider.model.trim(),
  );
}

export function imageProviderTestError(error: unknown) {
  return error instanceof Error ? error.message : 'Image API test failed before a response was returned.';
}

export function providerTypeSelectLabel(providerType: ProviderType) {
  return `${providerTypeLabel(providerType)} / ${PROVIDER_META[providerType].defaultModel}`;
}

export function officialUrlForProvider(provider: ReturnType<typeof useApiStore.getState>['providers'][number]) {
  return provider.providerType === 'custom'
    ? provider.officialUrl.trim()
    : PROVIDER_META[provider.providerType].officialUrl;
}

export function officialUrlForImageProvider(provider?: ImageProviderConfig) {
  if (!provider) {
    return '';
  }
  if (provider.type === 'midjourney') {
    return 'https://td.geeknow.top/';
  }
  if (provider.type === 'gemini') {
    return 'https://aistudio.google.com/app/apikey';
  }
  return 'https://platform.openai.com/api-keys';
}

export function openExternal(url?: string) {
  const cleanUrl = url?.trim();
  if (cleanUrl) {
    window.open(cleanUrl, '_blank', 'noopener,noreferrer');
  }
}

export function textModelWarning(model: string) {
  return IMAGE_MODEL_PATTERN.test(model)
    ? '当前选择的是图片生成模型，不适合用于临时对话。文本测试请换成 gemini-2.5-flash、gemini-2.5-pro、deepseek-chat 或其他聊天模型。'
    : undefined;
}
