import type { CallLLMInput, CallLLMResult } from './types';
import { extractChatResponseContent } from './chatResponseContent';
import { resolveGeeknowApiProxyUrl } from './geeknowGateway';
import { resolveZhcnAokeProxyUrl } from './zhcnAokeGateway';
import { notifyManagedAiResponse } from '../managedAiPoints';

interface OpenAIChatCompletionPayload {
  error?: string | {
    message?: string;
    detail?: unknown;
    code?: unknown;
    type?: unknown;
    param?: unknown;
  };
  message?: unknown;
  detail?: unknown;
  errors?: unknown;
}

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

function resolveChatCompletionsUrl(baseUrl: string) {
  const normalized = normalizeBaseUrl(baseUrl);
  if (normalized.endsWith('/chat/completions')) {
    return resolveGeeknowApiProxyUrl(resolveZhcnAokeProxyUrl(normalized));
  }
  return resolveGeeknowApiProxyUrl(resolveZhcnAokeProxyUrl(`${normalized}/chat/completions`));
}

export function normalizeOpenAICompatibleTransportError(error: unknown) {
  const message = error instanceof Error ? error.message.trim() : String(error ?? '').trim();
  if (/failed to fetch|fetch failed|network\s*error|networkerror|load failed|econnreset|econnrefused/i.test(message)) {
    return '无法连接到当前语言模型服务。可能是中转站暂时不可用或浏览器跨域被拦截。';
  }
  return message || '语言模型网络请求失败。';
}

export function extractOpenAICompatibleErrorMessage(payload: unknown, fallback: string) {
  if (payload && typeof payload === 'object') {
    const maybeError = 'error' in payload ? payload.error : undefined;
    if (typeof maybeError === 'string' && maybeError.trim()) {
      return maybeError.trim();
    }
    if (maybeError && typeof maybeError === 'object') {
      if ('message' in maybeError && String(maybeError.message ?? '').trim()) {
        return String(maybeError.message).trim();
      }
      if ('detail' in maybeError && String(maybeError.detail ?? '').trim()) {
        return String(maybeError.detail).trim();
      }
    }
    if ('message' in payload && String(payload.message ?? '').trim()) {
      return String(payload.message).trim();
    }
    if ('detail' in payload && payload.detail !== undefined) {
      const detail = typeof payload.detail === 'string' ? payload.detail : JSON.stringify(payload.detail);
      if (detail?.trim()) {
        return detail.trim().slice(0, 800);
      }
    }
    if ('errors' in payload && payload.errors !== undefined) {
      const errors = typeof payload.errors === 'string' ? payload.errors : JSON.stringify(payload.errors);
      if (errors?.trim()) {
        return errors.trim().slice(0, 800);
      }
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
    `API returned a non-JSON response (HTTP ${response.status}, ${contentType}).`,
    'Check whether the Base URL and Provider type match this endpoint.',
    preview ? `Response starts with: ${preview}` : undefined,
  ].filter(Boolean).join(' ');
}

function parseChatCompletionPayload(text: string, response: Response) {
  if (!text) {
    return { ok: true as const, payload: {} as OpenAIChatCompletionPayload };
  }
  try {
    return { ok: true as const, payload: JSON.parse(text) as OpenAIChatCompletionPayload };
  } catch {
    return { ok: false as const, error: nonJsonResponseMessage(response, text) };
  }
}

function parseStreamEventData(eventText: string) {
  return eventText
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trimStart())
    .join('\n')
    .trim();
}

async function readOpenAICompatibleStream(
  response: Response,
  onDelta: NonNullable<CallLLMInput['onDelta']>,
) {
  const reader = response.body?.getReader();
  if (!reader) {
    return { ok: false as const, error: 'API did not provide a readable response stream.' };
  }

  const decoder = new TextDecoder();
  const rawChunks: unknown[] = [];
  let buffer = '';
  let content = '';

  function consumeEvent(eventText: string) {
    const data = parseStreamEventData(eventText) || eventText.trim();
    if (!data || data === '[DONE]') {
      return;
    }

    let payload: unknown;
    try {
      payload = JSON.parse(data);
    } catch {
      return;
    }

    rawChunks.push(payload);
    if (payload && typeof payload === 'object' && 'error' in payload) {
      throw new Error(extractOpenAICompatibleErrorMessage(payload, 'Streaming request failed.'));
    }

    const delta = extractChatResponseContent(payload);
    if (!delta) {
      return;
    }

    content += delta;
    onDelta(delta);
  }

  while (true) {
    const { value, done } = await reader.read();
    if (value) {
      buffer += decoder.decode(value, { stream: !done });
    }

    const events = buffer.split(/\r?\n\r?\n/);
    buffer = events.pop() ?? '';
    events.forEach(consumeEvent);

    if (done) {
      break;
    }
  }

  if (buffer.trim()) {
    consumeEvent(buffer);
  }

  const finalContent = content.trim();
  if (!finalContent) {
    return {
      ok: false as const,
      error: 'API stream ended without a recognizable assistant text delta.',
      raw: { stream: true, chunks: rawChunks.slice(-20) },
    };
  }

  return {
    ok: true as const,
    content: finalContent,
    raw: { stream: true, chunks: rawChunks.slice(-20) },
  };
}

function createTimeoutSignal(timeoutMs = 45000, externalSignal?: AbortSignal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (externalSignal?.aborted) {
    controller.abort();
  } else {
    externalSignal?.addEventListener('abort', abort, { once: true });
  }
  const timeoutId = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  return {
    signal: controller.signal,
    cleanup: () => {
      globalThis.clearTimeout(timeoutId);
      externalSignal?.removeEventListener('abort', abort);
    },
  };
}

function toOpenAIMessage(message: CallLLMInput['messages'][number]) {
  if (!message.images?.length) {
    return {
      role: message.role,
      content: message.content,
    };
  }

  return {
    role: message.role,
    content: [
      { type: 'text', text: message.content },
      ...message.images.map((image) => ({
        type: 'image_url',
        image_url: {
          url: image.dataUrl,
        },
      })),
    ],
  };
}

interface OpenAIRequestCompatibility {
  maxTokenField: 'max_tokens' | 'max_completion_tokens';
  includeTemperature: boolean;
}

function compatibilityFromError(
  message: string,
  current: OpenAIRequestCompatibility,
): OpenAIRequestCompatibility {
  const next = { ...current };
  if (
    current.maxTokenField === 'max_tokens'
    && /max_tokens/i.test(message)
    && /(unsupported|not supported|unknown|unrecognized|invalid|not allowed|use max_completion_tokens)/i.test(message)
  ) {
    next.maxTokenField = 'max_completion_tokens';
  }
  if (
    current.includeTemperature
    && /temperature/i.test(message)
    && /(unsupported|not supported|unknown|unrecognized|invalid|not allowed|only (?:the )?default)/i.test(message)
  ) {
    next.includeTemperature = false;
  }
  return next;
}

function compatibilityChanged(
  current: OpenAIRequestCompatibility,
  next: OpenAIRequestCompatibility,
) {
  return current.maxTokenField !== next.maxTokenField
    || current.includeTemperature !== next.includeTemperature;
}

function openAIRequestBody(
  input: CallLLMInput,
  useStream: boolean,
  compatibility: OpenAIRequestCompatibility,
) {
  return {
    model: input.model,
    messages: input.messages.map(toOpenAIMessage),
    ...(compatibility.includeTemperature ? { temperature: input.temperature ?? 0.3 } : {}),
    [compatibility.maxTokenField]: input.maxTokens ?? 512,
    ...(useStream ? { stream: true } : {}),
  };
}

function rawWithHttpStatus(payload: unknown, status: number) {
  if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
    return { ...payload, httpStatus: status };
  }
  return { payload, httpStatus: status };
}

export async function callOpenAICompatible(input: CallLLMInput): Promise<CallLLMResult> {
  if (!input.baseUrl.trim()) {
    return { ok: false, error: 'Base URL is required.' };
  }

  if (!input.apiKey.trim()) {
    return { ok: false, error: 'API Key is required.' };
  }

  if (!input.model.trim()) {
    return { ok: false, error: 'Model is required.' };
  }

  let cleanupTimeout: (() => void) | undefined;
  try {
    const { signal, cleanup } = createTimeoutSignal(input.timeoutMs, input.signal);
    cleanupTimeout = cleanup;
    const useStream = Boolean(input.stream && input.onDelta);
    let compatibility: OpenAIRequestCompatibility = {
      maxTokenField: 'max_tokens',
      includeTemperature: true,
    };

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const response = await fetch(resolveChatCompletionsUrl(input.baseUrl), {
        method: 'POST',
        signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${input.apiKey}`,
          ...(input.requestId ? { 'X-Canvas-Request-Id': input.requestId } : {}),
        },
        body: JSON.stringify(openAIRequestBody(input, useStream, compatibility)),
      });
      notifyManagedAiResponse(response);

      if (useStream && response.ok && response.body) {
        return await readOpenAICompatibleStream(response, input.onDelta!);
      }

      const text = await response.text();
      const parsed = parseChatCompletionPayload(text, response);
      if (!parsed.ok) {
        return {
          ok: false,
          error: parsed.error,
          raw: {
            status: response.status,
            contentType: response.headers.get('content-type'),
            textPreview: compactResponsePreview(text),
          },
        };
      }
      const payload = parsed.payload;

      if (!response.ok) {
        const fallback = `Request failed with ${response.status}`;
        const detail = extractOpenAICompatibleErrorMessage(payload, fallback);
        const nextCompatibility = response.status === 400
          ? compatibilityFromError(detail, compatibility)
          : compatibility;
        if (attempt < 2 && compatibilityChanged(compatibility, nextCompatibility)) {
          compatibility = nextCompatibility;
          continue;
        }
        return {
          ok: false,
          error: detail === fallback ? fallback : `${detail} (HTTP ${response.status})`,
          raw: rawWithHttpStatus(payload, response.status),
        };
      }

      const content = extractChatResponseContent(payload);
      if (!content) {
        return {
          ok: false,
          error: 'API 请求成功，但响应中没有可识别的助手文本。请检查 Provider 类型、Base URL 或兼容接口返回格式。',
          raw: payload,
        };
      }

      return {
        ok: true,
        content,
        raw: payload,
      };
    }

    return { ok: false, error: 'OpenAI-compatible request parameter negotiation failed.' };
  } catch (error) {
    const aborted = error instanceof Error && error.name === 'AbortError';
    return {
      ok: false,
      error: aborted
        ? (input.signal?.aborted ? '请求已取消。' : '请求超时：API 未在限定时间内返回文本结果。接口可能可用但响应较慢，请稍后重试或减少上下文。')
        : normalizeOpenAICompatibleTransportError(error),
      raw: aborted ? { kind: 'timeout' } : {
        kind: 'transport',
        originalMessage: error instanceof Error ? error.message : String(error),
      },
    };
  } finally {
    cleanupTimeout?.();
  }
}
