import type { ImageProviderConfig } from '../types';
import {
  isZhcnAokeGatewayUrl,
  normalizeZhcnAokeImageModelForRequest,
  resolveZhcnAokeProxyUrl,
  zhcnAokeProxyPrefixForUrl,
} from './llm/zhcnAokeGateway';

export type ImageProviderProtocolId =
  | 'gemini-native'
  | 'openai-image'
  | 'openai-chat-image'
  | 'openai-models';

export interface ImageProviderProtocolInfo {
  id: ImageProviderProtocolId;
  label: string;
  endpoint: string;
  method: 'GET' | 'POST';
  enabled: boolean;
  note: string;
}

export interface ImageProviderProtocolSummary {
  siteLabel: string;
  usesLocalProxy: boolean;
  localProxyPrefix?: string;
  requestModel: string;
  protocols: ImageProviderProtocolInfo[];
  notes: string[];
}

function normalizeBaseUrl(baseUrl: string) {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return '';
  }
  try {
    const url = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`);
    url.pathname = url.pathname.replace(/\/{2,}/g, '/').replace(/\/+$/, '');
    return url.toString().replace(/\/+$/, '');
  } catch {
    return trimmed.replace(/([^:]\/)\/+/g, '$1').replace(/\/+$/, '');
  }
}

function endpoint(baseUrl: string, suffix: string) {
  const normalized = normalizeBaseUrl(baseUrl);
  if (!normalized) {
    return suffix;
  }
  if (normalized.toLowerCase().endsWith(suffix.toLowerCase())) {
    return normalized;
  }
  return `${normalized}${suffix}`;
}

function modelsEndpoint(baseUrl: string) {
  const normalized = normalizeBaseUrl(baseUrl);
  if (!normalized) {
    return '/models';
  }
  const lower = normalized.toLowerCase();
  if (lower.endsWith('/models')) {
    return normalized;
  }
  if (lower.endsWith('/v1')) {
    return `${normalized}/models`;
  }
  return `${normalized}/v1/models`;
}

function proxiedEndpoint(value: string, shouldProxy: boolean) {
  return shouldProxy ? resolveZhcnAokeProxyUrl(value) : value;
}

function siteLabel(provider: ImageProviderConfig) {
  if (isZhcnAokeGatewayUrl(provider.baseUrl)) {
    return 'ZHCN Aoke';
  }
  if (provider.type === 'gemini') {
    return 'Google Gemini';
  }
  return 'OpenAI-compatible';
}

function isGeminiLikeImageModel(model: string) {
  const compact = model.toLowerCase().replace(/[\s_-]+/g, '');
  return compact.includes('gemini') || compact.includes('nanobanana');
}

export function imageProviderProtocolSummary(provider: ImageProviderConfig): ImageProviderProtocolSummary {
  const isZhcnAoke = isZhcnAokeGatewayUrl(provider.baseUrl);
  const requestModel = normalizeZhcnAokeImageModelForRequest(provider.baseUrl, provider.model) ?? provider.model.trim();
  const notes: string[] = [];
  if (isZhcnAoke) {
    notes.push('该站点通过本地同源代理访问，避免浏览器 CORS 拦截。');
    if (requestModel !== provider.model.trim()) {
      notes.push(`请求模型会从 ${provider.model.trim()} 映射为 ${requestModel}，匹配该站点模型列表。`);
    }
  }

  if (provider.type === 'gemini') {
    const baseEndpoint = endpoint(provider.baseUrl || 'https://generativelanguage.googleapis.com/v1beta', `/models/${requestModel || '{model}'}:generateContent`);
    return {
      siteLabel: siteLabel(provider),
      usesLocalProxy: false,
      requestModel,
      protocols: [
        {
          id: 'gemini-native',
          label: 'Gemini Native',
          endpoint: baseEndpoint,
          method: 'POST',
          enabled: true,
          note: '原生 Gemini generateContent，图片通过 responseModalities/responseFormat 返回。',
        },
        {
          id: 'openai-models',
          label: '模型列表',
          endpoint: endpoint(provider.baseUrl || 'https://generativelanguage.googleapis.com/v1beta', '/models'),
          method: 'GET',
          enabled: true,
          note: '用于拉取模型列表。',
        },
      ],
      notes,
    };
  }

  const generationEndpoint = endpoint(provider.baseUrl, '/images/generations');
  const editsEndpoint = endpoint(provider.baseUrl, '/images/edits');
  const chatEndpoint = endpoint(provider.baseUrl, '/chat/completions');
  const modelsUrl = modelsEndpoint(provider.baseUrl);
  const chatImageEnabled = isGeminiLikeImageModel(provider.model);

  return {
    siteLabel: siteLabel(provider),
    usesLocalProxy: isZhcnAoke,
    localProxyPrefix: zhcnAokeProxyPrefixForUrl(provider.baseUrl),
    requestModel,
    protocols: [
      {
        id: 'openai-image',
        label: 'OpenAI Images',
        endpoint: proxiedEndpoint(generationEndpoint, isZhcnAoke),
        method: 'POST',
        enabled: true,
        note: '文本生图走 /images/generations；参考图或局部编辑走 /images/edits。',
      },
      {
        id: 'openai-chat-image',
        label: 'Chat Image',
        endpoint: proxiedEndpoint(chatEndpoint, isZhcnAoke),
        method: 'POST',
        enabled: chatImageEnabled,
        note: chatImageEnabled
          ? 'Gemini/Nano Banana 等兼容模型会优先尝试 chat/completions。'
          : '当前 GPT Image 模型不走该协议。',
      },
      {
        id: 'openai-models',
        label: '模型列表',
        endpoint: proxiedEndpoint(modelsUrl, isZhcnAoke),
        method: 'GET',
        enabled: true,
        note: '用于拉取可用模型和能力分类。',
      },
      {
        id: 'openai-image',
        label: 'OpenAI Edits',
        endpoint: proxiedEndpoint(editsEndpoint, isZhcnAoke),
        method: 'POST',
        enabled: true,
        note: '存在参考图、遮罩或编辑模式时使用。',
      },
    ],
    notes,
  };
}
