import type { CallLLMInput, CallLLMResult } from './types';

interface OpenAIChatCompletionPayload {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
  error?: {
    message?: string;
  };
  message?: string;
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
    return normalized;
  }
  return `${normalized}/chat/completions`;
}

function extractErrorMessage(payload: unknown, fallback: string) {
  if (payload && typeof payload === 'object') {
    const maybeError = 'error' in payload ? payload.error : undefined;
    if (maybeError && typeof maybeError === 'object' && 'message' in maybeError) {
      return String(maybeError.message);
    }
    if ('message' in payload) {
      return String(payload.message);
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

function createTimeoutSignal(timeoutMs = 45000, externalSignal?: AbortSignal) {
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
    const response = await fetch(resolveChatCompletionsUrl(input.baseUrl), {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${input.apiKey}`,
      },
      body: JSON.stringify({
        model: input.model,
        messages: input.messages.map(toOpenAIMessage),
        temperature: input.temperature ?? 0.3,
        max_tokens: input.maxTokens ?? 512,
      }),
    });
    cleanupTimeout();
    cleanupTimeout = undefined;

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
      return {
        ok: false,
        error: extractErrorMessage(payload, `Request failed with ${response.status}`),
        raw: payload,
      };
    }

    const content = payload.choices?.[0]?.message?.content;
    return {
      ok: true,
      content: typeof content === 'string' ? content : JSON.stringify(payload, null, 2),
      raw: payload,
    };
  } catch (error) {
    cleanupTimeout?.();
    return {
      ok: false,
      error: error instanceof Error && error.name === 'AbortError'
        ? (input.signal?.aborted ? '请求已取消。' : '请求超时：API 未在限定时间内返回文本结果。接口可能可用但响应较慢，请稍后重试或减少上下文。')
        : error instanceof Error ? error.message : 'Unknown request error.',
    };
  }
}
