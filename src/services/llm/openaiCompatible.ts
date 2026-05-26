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
  return baseUrl.trim().replace(/\/+$/, '');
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
    const payload = (text ? JSON.parse(text) : {}) as OpenAIChatCompletionPayload;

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
        ? (input.signal?.aborted ? '请求已取消。' : 'Request timed out. The API did not return a chat response in time.')
        : error instanceof Error ? error.message : 'Unknown request error.',
    };
  }
}
