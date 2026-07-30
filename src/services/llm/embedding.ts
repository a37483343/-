import type { EmbedTextsInput, EmbedTextsResult } from './types';
import { resolveZhcnAokeProxyUrl } from './zhcnAokeGateway';

interface OpenAIEmbeddingPayload {
  data?: Array<{
    embedding?: number[];
    index?: number;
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

function resolveEmbeddingsUrl(baseUrl: string) {
  const normalized = normalizeBaseUrl(baseUrl);
  if (normalized.endsWith('/embeddings')) {
    return resolveZhcnAokeProxyUrl(normalized);
  }
  return resolveZhcnAokeProxyUrl(`${normalized}/embeddings`);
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

function createTimeoutSignal(timeoutMs = 30000) {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
  return { signal: controller.signal, timeoutId };
}

export async function callOpenAICompatibleEmbeddings(input: EmbedTextsInput): Promise<EmbedTextsResult> {
  if (!input.baseUrl.trim()) {
    return { ok: false, error: 'Embedding Base URL is required.' };
  }
  if (!input.apiKey.trim()) {
    return { ok: false, error: 'Embedding API Key is required.' };
  }
  if (!input.model.trim()) {
    return { ok: false, error: 'Embedding model is required.' };
  }
  if (!input.inputs.length || input.inputs.some((value) => !value.trim())) {
    return { ok: false, error: 'Embedding input text is required.' };
  }

  try {
    const { signal, timeoutId } = createTimeoutSignal(input.timeoutMs);
    const response = await fetch(resolveEmbeddingsUrl(input.baseUrl), {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${input.apiKey}`,
      },
      body: JSON.stringify({
        model: input.model,
        input: input.inputs,
        ...(input.dimensions ? { dimensions: input.dimensions } : {}),
      }),
    });
    window.clearTimeout(timeoutId);

    const text = await response.text();
    const payload = (text ? JSON.parse(text) : {}) as OpenAIEmbeddingPayload;
    if (!response.ok) {
      return {
        ok: false,
        error: extractErrorMessage(payload, `Embedding request failed with ${response.status}`),
        raw: payload,
      };
    }

    const embeddings = (payload.data ?? [])
      .filter((item): item is { embedding: number[]; index?: number } => (
        Array.isArray(item.embedding) &&
        item.embedding.every((value) => typeof value === 'number')
      ))
      .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
      .map((item) => item.embedding);

    if (embeddings.length !== input.inputs.length) {
      return {
        ok: false,
        error: 'Embedding API returned an unexpected number of vectors.',
        raw: payload,
      };
    }

    return {
      ok: true,
      embeddings,
      raw: payload,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error && error.name === 'AbortError'
        ? 'Embedding request timed out.'
        : error instanceof Error ? error.message : 'Unknown embedding request error.',
    };
  }
}
