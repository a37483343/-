import type { DiscoveredModel, ModelCapability, ProviderType } from './types';
import { resolveZhcnAokeProxyUrl } from './zhcnAokeGateway';

export interface FetchProviderModelsInput {
  providerType: ProviderType;
  baseUrl: string;
  apiKey?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface FetchProviderModelsResult {
  ok: boolean;
  models: DiscoveredModel[];
  attemptedUrls: string[];
  sourceUrl?: string;
  httpStatus?: number;
  error?: string;
  raw?: unknown;
}

interface ModelListPayload {
  data?: unknown;
  models?: unknown;
  error?: unknown;
  message?: unknown;
}

const DEFAULT_MODEL_DISCOVERY_TIMEOUT_MS = 22000;

function normalizeBaseUrl(baseUrl: string) {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return '';
  }
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      url.pathname = url.pathname.replace(/\/{2,}/g, '/').replace(/\/+$/, '');
      return url.toString().replace(/\/+$/, '');
    } catch {
      // Fall through to string normalization for partially typed URLs.
    }
  }
  return trimmed.replace(/([^:]\/)\/+/g, '$1').replace(/\/+$/, '');
}

function uniqueStrings(values: string[]) {
  const seen = new Set<string>();
  return values
    .map((value) => value.trim())
    .filter(Boolean)
    .filter((value) => {
      const key = value.toLowerCase();
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
}

function appendQueryParam(url: string, key: string, value?: string) {
  if (!value?.trim()) {
    return url;
  }
  try {
    const parsed = new URL(url, window.location.origin);
    parsed.searchParams.set(key, value.trim());
    return parsed.toString();
  } catch {
    const joiner = url.includes('?') ? '&' : '?';
    return `${url}${joiner}${encodeURIComponent(key)}=${encodeURIComponent(value.trim())}`;
  }
}

function resolveOpenAICompatibleModelUrls(baseUrl: string) {
  const normalized = normalizeBaseUrl(baseUrl);
  if (!normalized) {
    return [];
  }

  const lower = normalized.toLowerCase();
  if (lower.endsWith('/models')) {
    return [resolveZhcnAokeProxyUrl(normalized)];
  }
  if (lower.endsWith('/chat/completions')) {
    return [resolveZhcnAokeProxyUrl(normalized.replace(/\/chat\/completions$/i, '/models'))];
  }
  if (lower.endsWith('/images/generations')) {
    return [resolveZhcnAokeProxyUrl(normalized.replace(/\/images\/generations$/i, '/models'))];
  }
  if (lower.endsWith('/v1')) {
    return uniqueStrings([`${normalized}/models`, normalized.replace(/\/v1$/i, '/models')])
      .map(resolveZhcnAokeProxyUrl);
  }

  return uniqueStrings([`${normalized}/v1/models`, `${normalized}/models`])
    .map(resolveZhcnAokeProxyUrl);
}

function parsedUrl(value: string) {
  const normalized = normalizeBaseUrl(value);
  if (!normalized) {
    return undefined;
  }
  try {
    return new URL(normalized.includes('://') ? normalized : `https://${normalized}`);
  } catch {
    return undefined;
  }
}

function isLocalApp() {
  return typeof window !== 'undefined' &&
    (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost');
}

function resolveNewApiPricingUrls(baseUrl: string) {
  const url = parsedUrl(baseUrl);
  if (!url) {
    return [];
  }

  if (url.hostname === 'td.geeknow.top' || url.hostname === 'geeknow.top' || url.hostname === 'www.geeknow.top') {
    return isLocalApp()
      ? ['/__geeknow/api/pricing', 'https://www.geeknow.top/api/pricing']
      : ['https://www.geeknow.top/api/pricing'];
  }

  return [];
}

function resolveLocalGeminiProxyBaseUrl(baseUrl: string) {
  if (!isLocalApp()) {
    return undefined;
  }
  try {
    const url = new URL(baseUrl);
    if (url.hostname !== 'generativelanguage.googleapis.com') {
      return undefined;
    }
    const basePath = url.pathname.replace(/^\/+|\/+$/g, '');
    return `/__gemini${basePath ? `/${basePath}` : ''}`;
  } catch {
    return undefined;
  }
}

function resolveGeminiModelUrls(baseUrl: string, apiKey?: string) {
  const normalized = normalizeBaseUrl(baseUrl || 'https://generativelanguage.googleapis.com/v1beta');
  const proxiedBaseUrl = resolveLocalGeminiProxyBaseUrl(normalized) ?? normalized;
  const modelUrl = proxiedBaseUrl.toLowerCase().endsWith('/models')
    ? proxiedBaseUrl
    : `${proxiedBaseUrl}/models`;
  return [appendQueryParam(modelUrl, 'key', apiKey)];
}

function createTimeoutSignal(timeoutMs = DEFAULT_MODEL_DISCOVERY_TIMEOUT_MS, externalSignal?: AbortSignal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (externalSignal?.aborted) {
    controller.abort();
  } else {
    externalSignal?.addEventListener('abort', abort, { once: true });
  }
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
  return {
    signal: controller.signal,
    cleanup: () => {
      window.clearTimeout(timeoutId);
      externalSignal?.removeEventListener('abort', abort);
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function errorMessageFromPayload(payload: unknown, fallback: string) {
  if (isRecord(payload)) {
    const error = payload.error;
    if (typeof error === 'string') {
      return error;
    }
    if (isRecord(error) && typeof error.message === 'string') {
      return error.message;
    }
    if (typeof payload.message === 'string') {
      return payload.message;
    }
  }
  return fallback;
}

function compactResponsePreview(text: string) {
  return text.replace(/\s+/g, ' ').trim().slice(0, 180);
}

function nonJsonResponseMessage(response: Response, text: string) {
  const contentType = response.headers.get('content-type') || 'unknown content-type';
  const preview = compactResponsePreview(text);
  return [
    `Model list endpoint returned a non-JSON response (HTTP ${response.status}, ${contentType}).`,
    'Check whether the Base URL is an API endpoint and whether the Provider type matches this gateway.',
    preview ? `Response starts with: ${preview}` : undefined,
  ].filter(Boolean).join(' ');
}

function parseModelListPayload(text: string, response: Response) {
  if (!text) {
    return { ok: true as const, payload: {} as ModelListPayload };
  }
  try {
    return { ok: true as const, payload: JSON.parse(text) as ModelListPayload };
  } catch {
    return { ok: false as const, error: nonJsonResponseMessage(response, text) };
  }
}

function normalizeModelId(rawId: string, providerType: ProviderType) {
  const cleanId = rawId.trim();
  if (providerType === 'gemini') {
    return cleanId.replace(/^models\//, '');
  }
  return cleanId;
}

function modelIdFromItem(item: unknown, providerType: ProviderType) {
  if (typeof item === 'string') {
    return normalizeModelId(item, providerType);
  }
  if (!isRecord(item)) {
    return '';
  }
  const rawId = item.id ?? item.model ?? item.model_name ?? item.name ?? item.baseModelId ?? item.base_model_id;
  return typeof rawId === 'string' ? normalizeModelId(rawId, providerType) : '';
}

function modelLabelFromItem(item: unknown, id: string) {
  if (!isRecord(item)) {
    return id;
  }
  const label = item.displayName ?? item.display_name ?? item.label ?? item.model_name ?? item.name;
  return typeof label === 'string' ? label.replace(/^models\//, '') : id;
}

function payloadItems(payload: ModelListPayload) {
  if (Array.isArray(payload.data)) {
    return payload.data;
  }
  if (Array.isArray(payload.models)) {
    return payload.models;
  }
  if (Array.isArray(payload)) {
    return payload;
  }
  return [];
}

function addCapability(caps: Set<ModelCapability>, cap: ModelCapability) {
  if (cap !== 'unknown') {
    caps.add(cap);
  }
}

function capabilityFromToken(token: string): ModelCapability | undefined {
  const normalized = token.trim().toLowerCase().replace(/[\s_.-]+/g, '-');
  if (!normalized) {
    return undefined;
  }
  if (/(image|img|vision-output|txt2img|generations|imagen|dall-e|dalle|flux|sdxl|stable-diffusion)/i.test(normalized)) {
    return 'image';
  }
  if (/(video|sora|veo|kling|runway|pika|hailuo|seedance)/i.test(normalized)) {
    return 'video';
  }
  if (/(audio|speech|tts|voice|music|whisper)/i.test(normalized)) {
    return 'audio';
  }
  if (/(embed|embedding|embed-content)/i.test(normalized)) {
    return 'embedding';
  }
  if (/(chat|text|generate-content|chat-completion|completion|responses|message)/i.test(normalized)) {
    return 'chat';
  }
  return undefined;
}

function collectCapabilityTokens(value: unknown, tokens: string[] = [], depth = 0) {
  if (depth > 3 || value === undefined || value === null) {
    return tokens;
  }
  if (typeof value === 'string') {
    tokens.push(value);
    return tokens;
  }
  if (typeof value === 'boolean' || typeof value === 'number') {
    return tokens;
  }
  if (Array.isArray(value)) {
    value.forEach((item) => collectCapabilityTokens(item, tokens, depth + 1));
    return tokens;
  }
  if (isRecord(value)) {
    Object.entries(value).forEach(([key, nested]) => {
      if (nested === true) {
        tokens.push(key);
      } else if (
        /modalit|capabilit|support|method|type|task|mode|feature|output|input|action/i.test(key)
      ) {
        tokens.push(key);
        collectCapabilityTokens(nested, tokens, depth + 1);
      }
    });
  }
  return tokens;
}

function capabilitiesFromApi(item: unknown) {
  if (!isRecord(item)) {
    return [];
  }
  const rawTokens = [
    item.modalities,
    item.input_modalities,
    item.output_modalities,
    item.inputModalities,
    item.outputModalities,
    item.capabilities,
    item.supportedGenerationMethods,
    item.supported_generation_methods,
    item.supported_actions,
    item.supportedActions,
    item.supported_endpoint_types,
    item.supportedEndpointTypes,
    item.billing_labels,
    item.billingLabels,
    item.tags,
    item.description,
    item.type,
    item.task,
    item.mode,
  ].flatMap((value) => collectCapabilityTokens(value));

  const caps = new Set<ModelCapability>();
  const inputTokens = [
    item.input_modalities,
    item.inputModalities,
    item.supported_input_modalities,
    item.supportedInputModalities,
  ].flatMap((value) => collectCapabilityTokens(value));
  if (inputTokens.some((token) => /(?:^|[\s_.-])(image|img|vision)(?:$|[\s_.-])/i.test(token))) {
    caps.add('vision');
    caps.add('chat');
  }
  rawTokens.forEach((token) => {
    const cap = capabilityFromToken(token);
    if (cap) {
      addCapability(caps, cap);
    }
  });
  return [...caps];
}

function capabilitiesFromModelId(id: string) {
  const compact = id.toLowerCase();
  const caps = new Set<ModelCapability>();
  if (/(gpt-image|image-preview|image|imagen|dall[-_ ]?e|dalle|nano[-_ ]?banana|flux|sdxl|stable-diffusion|_imagine|imagine|upscale|inpaint|seedream|ideogram|recraft|kolors|jimeng|dreamina)/i.test(compact)) {
    caps.add('image');
  }
  if (/(video|sora|veo|kling|runway|hailuo|seedance|pika|wan\d|wan[-_ ]?\d|grok[-_.].*video)/i.test(compact)) {
    caps.add('video');
  }
  if (/(embedding|embed|text-embedding)/i.test(compact)) {
    caps.add('embedding');
  }
  if (/(audio|whisper|tts|speech|voice|music)/i.test(compact)) {
    caps.add('audio');
  }
  if (/(vision|multimodal|(?:^|[-_.])vl(?:[-_.]|$)|gpt[-_.]?(?:4o|4\.1|5)|claude|gemini(?!.*(?:image|imagen))|qwen.*(?:vl|omni)|glm[-_.]?4v)/i.test(compact)) {
    caps.add('vision');
    caps.add('chat');
  }
  if (!caps.size && /(gpt|claude|deepseek|qwen|glm|gemini|kimi|minimax|mistral|llama|yi-|doubao|moonshot|ernie)/i.test(compact)) {
    caps.add('chat');
  }
  return [...caps];
}

export function classifyDiscoveredModel(item: unknown, id: string): Pick<DiscoveredModel, 'capabilities' | 'confidence'> {
  const apiCapabilities = capabilitiesFromApi(item);
  const ruleCapabilities = capabilitiesFromModelId(id);
  const merged = uniqueStrings([...apiCapabilities, ...ruleCapabilities]) as ModelCapability[];
  if (merged.length) {
    return {
      capabilities: merged,
      confidence: apiCapabilities.length ? 'api' : 'rule',
    };
  }
  return {
    capabilities: ['unknown'],
    confidence: 'rule',
  };
}

export function normalizeDiscoveredModels(items: unknown[], providerType: ProviderType) {
  const seen = new Set<string>();
  const models: DiscoveredModel[] = [];
  items.forEach((item) => {
    const id = modelIdFromItem(item, providerType);
    if (!id) {
      return;
    }
    const key = id.toLowerCase();
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    const classified = classifyDiscoveredModel(item, id);
    models.push({
      id,
      label: modelLabelFromItem(item, id),
      capabilities: classified.capabilities,
      confidence: classified.confidence,
      raw: item,
    });
  });
  return models;
}

function providerUsesGeminiModelsApi(providerType: ProviderType) {
  return providerType === 'gemini';
}

function requestHeaders(input: FetchProviderModelsInput, url?: string) {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (url?.includes('/api/pricing')) {
    return headers;
  }
  if (providerUsesGeminiModelsApi(input.providerType)) {
    if (input.apiKey?.trim()) {
      headers['x-goog-api-key'] = input.apiKey.trim();
    }
    return headers;
  }
  if (input.apiKey?.trim()) {
    headers.Authorization = `Bearer ${input.apiKey.trim()}`;
  }
  return headers;
}

function fetchUrls(input: FetchProviderModelsInput) {
  const pricingUrls = resolveNewApiPricingUrls(input.baseUrl);
  if (pricingUrls.length) {
    return pricingUrls;
  }
  if (providerUsesGeminiModelsApi(input.providerType)) {
    return resolveGeminiModelUrls(input.baseUrl, input.apiKey);
  }
  return uniqueStrings([
    ...resolveOpenAICompatibleModelUrls(input.baseUrl),
  ]);
}

export async function fetchProviderModels(input: FetchProviderModelsInput): Promise<FetchProviderModelsResult> {
  const attemptedUrls = fetchUrls(input);
  if (!attemptedUrls.length) {
    return {
      ok: false,
      models: [],
      attemptedUrls: [],
      error: '请先填写 API 中转站地址或 Base URL。',
    };
  }

  let lastError = '';
  let lastStatus: number | undefined;
  for (const url of attemptedUrls) {
    let cleanupTimeout: (() => void) | undefined;
    try {
      const { signal, cleanup } = createTimeoutSignal(input.timeoutMs, input.signal);
      cleanupTimeout = cleanup;
      const response = await fetch(url, {
        method: 'GET',
        signal,
        headers: requestHeaders(input, url),
      });
      lastStatus = response.status;
      cleanupTimeout();
      cleanupTimeout = undefined;

      const text = await response.text();
      const parsed = parseModelListPayload(text, response);
      if (!parsed.ok) {
        lastError = parsed.error;
        continue;
      }
      const payload = parsed.payload;
      if (!response.ok) {
        lastError = errorMessageFromPayload(payload, `模型列表请求失败：HTTP ${response.status}`);
        continue;
      }

      const items = payloadItems(payload);
      const models = normalizeDiscoveredModels(items, input.providerType);
      if (!models.length) {
        lastError = '中转站返回了模型列表响应，但没有找到可用模型 id。';
        continue;
      }
      return {
        ok: true,
        models,
        attemptedUrls,
        sourceUrl: url,
        httpStatus: response.status,
        raw: payload,
      };
    } catch (error) {
      cleanupTimeout?.();
      if (error instanceof Error && error.name === 'AbortError') {
        lastError = input.signal?.aborted ? '模型拉取已取消。' : '模型拉取超时，请检查中转站地址或稍后重试。';
      } else if (error instanceof TypeError) {
        lastError = `${error.message}。如果地址正确，可能是该中转站不允许浏览器跨域请求。`;
      } else {
        lastError = error instanceof Error ? error.message : '模型拉取失败。';
      }
    }
  }

  return {
    ok: false,
    models: [],
    attemptedUrls,
    httpStatus: lastStatus,
    error: lastError || '没有可用的模型列表接口。',
  };
}

export function modelMatchesCapability(model: DiscoveredModel, capability: ModelCapability) {
  return model.capabilities.includes(capability);
}

export function discoveredModelIdsForCapability(models: DiscoveredModel[] | undefined, capability: ModelCapability) {
  return (models ?? [])
    .filter((model) => modelMatchesCapability(model, capability))
    .map((model) => model.id);
}

export function isPrimaryImageGenerationModel(modelId: string) {
  const normalized = modelId.trim().toLowerCase();
  const displaySuffixStripped = normalized
    .replace(/\s*(?:\[[^\]]+\]|\([^)]*\)|（[^）]*）)\s*$/g, '')
    .trim();
  const compact = displaySuffixStripped.replace(/[\s_.-]+/g, '');
  return normalized === 'gpt-image-2' ||
    normalized === 'gpt-image-2-2k' ||
    normalized === 'gpt-image-2-4k' ||
    normalized === 'nanobanana2' ||
    normalized === 'nano-banana-2' ||
    normalized === 'nano-banana-pro' ||
    compact === 'image2' ||
    compact === 'gptimage2' ||
    compact === 'nanobanana2' ||
    compact === 'nanobananapro' ||
    displaySuffixStripped === 'gemini-3.1-flash-image' ||
    displaySuffixStripped === 'gemini-3.1-flash-image-preview' ||
    displaySuffixStripped === 'gemini-3-pro-image' ||
    displaySuffixStripped === 'gemini-3-pro-image-preview';
}

export function primaryImageModelIds(models: DiscoveredModel[] | undefined) {
  return discoveredModelIdsForCapability(models, 'image').filter(isPrimaryImageGenerationModel);
}

export function mergeModelLists(current: string[], incoming: string[]) {
  return uniqueStrings([...current, ...incoming]);
}
