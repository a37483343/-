import type { CallLLMInput, CallLLMResult, LLMMessage } from './types';

interface AnthropicPayload {
  content?: Array<{
    type?: string;
    text?: string;
  }>;
  error?: {
    message?: string;
  };
  message?: string;
}

function normalizeBaseUrl(baseUrl: string) {
  return baseUrl.trim().replace(/\/+$/, '');
}

function resolveMessagesUrl(baseUrl: string) {
  const normalized = normalizeBaseUrl(baseUrl || 'https://api.anthropic.com/v1');
  if (normalized.endsWith('/messages')) {
    return normalized;
  }
  return `${normalized}/messages`;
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

function extractContent(payload: AnthropicPayload) {
  const textBlocks = payload.content
    ?.filter((part) => part.type === 'text' && typeof part.text === 'string')
    .map((part) => part.text)
    .filter(Boolean);

  return textBlocks?.join('\n\n').trim();
}

function createTimeoutSignal(timeoutMs = 60000, externalSignal?: AbortSignal) {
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

function toAnthropicImageBlock(dataUrl: string, fallbackMimeType: string) {
  const match = /^data:([^;,]+);base64,(.+)$/i.exec(dataUrl);
  if (!match) {
    return undefined;
  }
  return {
    type: 'image',
    source: {
      type: 'base64',
      media_type: match[1] || fallbackMimeType,
      data: match[2],
    },
  };
}

function toAnthropicMessages(messages: LLMMessage[]) {
  return messages
    .filter((message) => message.role !== 'system')
    .map((message) => {
      if (!message.images?.length) {
        return {
          role: message.role === 'assistant' ? 'assistant' : 'user',
          content: message.content,
        };
      }
      const content = [
        ...(message.content.trim() ? [{ type: 'text', text: message.content }] : []),
        ...message.images
          .map((image) => toAnthropicImageBlock(image.dataUrl, image.mimeType))
          .filter((block): block is NonNullable<typeof block> => Boolean(block)),
      ];
      return {
        role: message.role === 'assistant' ? 'assistant' : 'user',
        content,
      };
    });
}

export async function callAnthropic(input: CallLLMInput): Promise<CallLLMResult> {
  if (!input.baseUrl.trim()) {
    return { ok: false, error: 'Base URL is required.' };
  }

  if (!input.apiKey.trim()) {
    return { ok: false, error: 'API Key is required.' };
  }

  if (!input.model.trim()) {
    return { ok: false, error: 'Model is required.' };
  }

  const system = input.messages
    .filter((message) => message.role === 'system')
    .map((message) => message.content)
    .join('\n\n')
    .trim();
  const messages = toAnthropicMessages(input.messages);

  if (!messages.length) {
    return { ok: false, error: 'At least one user message is required.' };
  }

  let cleanupTimeout: (() => void) | undefined;
  try {
    const { signal, cleanup } = createTimeoutSignal(input.timeoutMs, input.signal);
    cleanupTimeout = cleanup;
    const response = await fetch(resolveMessagesUrl(input.baseUrl), {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': input.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: input.model,
        messages,
        system: system || undefined,
        temperature: input.temperature ?? 0.3,
        max_tokens: input.maxTokens ?? 1024,
      }),
    });
    cleanupTimeout();
    cleanupTimeout = undefined;

    const text = await response.text();
    const payload = (text ? JSON.parse(text) : {}) as AnthropicPayload;

    if (!response.ok) {
      return {
        ok: false,
        error: extractErrorMessage(payload, `Request failed with ${response.status}`),
        raw: payload,
      };
    }

    const content = extractContent(payload);
    return {
      ok: true,
      content: content || JSON.stringify(payload, null, 2),
      raw: payload,
    };
  } catch (error) {
    cleanupTimeout?.();
    return {
      ok: false,
      error: error instanceof Error && error.name === 'AbortError'
        ? (input.signal?.aborted ? '请求已取消。' : 'Request timed out. The Anthropic API did not return a text response in time.')
        : error instanceof Error ? error.message : 'Unknown request error.',
    };
  }
}
