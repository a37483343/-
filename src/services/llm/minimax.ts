import type { CallLLMInput, CallLLMResult } from './types';

interface MiniMaxPayload {
  choices?: Array<{
    message?: {
      content?: string;
    };
    messages?: Array<{
      text?: string;
      content?: string;
    }>;
  }>;
  reply?: string;
  output_text?: string;
  base_resp?: {
    status_code?: number;
    status_msg?: string;
  };
  error?: {
    message?: string;
  };
  message?: string;
}

function normalizeBaseUrl(baseUrl: string) {
  return baseUrl.trim().replace(/\/+$/, '');
}

function resolveMiniMaxUrl(baseUrl: string) {
  const normalized = normalizeBaseUrl(baseUrl || 'https://api.minimax.io/v1');
  if (normalized.endsWith('/text/chatcompletion_v2')) {
    return normalized;
  }
  return `${normalized}/text/chatcompletion_v2`;
}

function extractErrorMessage(payload: unknown, fallback: string) {
  if (payload && typeof payload === 'object') {
    if ('base_resp' in payload) {
      const baseResp = payload.base_resp;
      if (baseResp && typeof baseResp === 'object' && 'status_msg' in baseResp) {
        return String(baseResp.status_msg);
      }
    }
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

function extractContent(payload: MiniMaxPayload) {
  const choice = payload.choices?.[0];
  return choice?.message?.content ??
    choice?.messages?.map((message) => message.text ?? message.content ?? '').join('').trim() ??
    payload.reply ??
    payload.output_text;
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

export async function callMiniMax(input: CallLLMInput): Promise<CallLLMResult> {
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
    const response = await fetch(resolveMiniMaxUrl(input.baseUrl), {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${input.apiKey}`,
      },
      body: JSON.stringify({
        model: input.model,
        messages: input.messages,
        temperature: input.temperature ?? 0.3,
        max_tokens: input.maxTokens ?? 1024,
      }),
    });
    cleanupTimeout();
    cleanupTimeout = undefined;

    const text = await response.text();
    const payload = (text ? JSON.parse(text) : {}) as MiniMaxPayload;

    if (!response.ok || (payload.base_resp?.status_code && payload.base_resp.status_code !== 0)) {
      return {
        ok: false,
        error: extractErrorMessage(payload, `Request failed with ${response.status}`),
        raw: payload,
      };
    }

    const content = extractContent(payload);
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
        ? (input.signal?.aborted ? '请求已取消。' : 'Request timed out. The MiniMax API did not return a text response in time.')
        : error instanceof Error ? error.message : 'Unknown request error.',
    };
  }
}
