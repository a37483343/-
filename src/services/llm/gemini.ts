import type {
  CallLLMInput,
  CallLLMResult,
  GenerateImageInput,
  GenerateImageResult,
  LLMMessage,
} from './types';

interface GeminiPayload {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
        inlineData?: {
          mimeType?: string;
          data?: string;
        };
        inline_data?: {
          mime_type?: string;
          data?: string;
        };
      }>;
    };
  }>;
  error?: {
    message?: string;
  };
}

type GeminiImagePayloadMode = 'responseFormat' | 'imageConfig';

const MODEL_ALIASES: Record<string, string> = {
  'nano banana': 'gemini-2.5-flash-image',
  'nano banana 2': 'gemini-3.1-flash-image',
  'nano-banana-2': 'gemini-3.1-flash-image',
  nanobanana2: 'gemini-3.1-flash-image',
  'gemini 2.5 flash image': 'gemini-2.5-flash-image',
  'gemini 3.1 flash image': 'gemini-3.1-flash-image',
  'gemini 3.1 flash image preview': 'gemini-3.1-flash-image-preview',
  'nano banana pro': 'gemini-3-pro-image',
  'nano-banana-pro': 'gemini-3-pro-image',
  nanobananapro: 'gemini-3-pro-image',
  'gemini 3 pro image': 'gemini-3-pro-image',
  'gemini 3 pro image preview': 'gemini-3-pro-image-preview',
};
const GEMINI_PROXY_PREFIX = '/__gemini';

function stripModelDisplaySuffix(model: string) {
  return model
    .replace(/\s*(?:\[[^\]]+\]|\([^)]*\)|（[^）]*）)\s*$/g, '')
    .trim();
}

function compactModelKey(model: string) {
  return model.toLowerCase().replace(/[\s_-]+/g, '');
}

function normalizeBaseUrl(baseUrl: string) {
  return baseUrl.trim().replace(/\/+$/, '');
}

function resolveGeminiUrl(baseUrl: string, model: string) {
  const normalized = normalizeBaseUrl(baseUrl || 'https://generativelanguage.googleapis.com/v1beta');
  const cleanModel = normalizeGeminiImageModel(model);
  const proxiedBaseUrl = resolveLocalGeminiProxyBaseUrl(normalized);
  if (proxiedBaseUrl) {
    return `${proxiedBaseUrl}/models/${encodeURIComponent(cleanModel)}:generateContent`;
  }
  return `${normalized}/models/${encodeURIComponent(cleanModel)}:generateContent`;
}

export function normalizeGeminiImageModel(model?: string) {
  const cleanModel = stripModelDisplaySuffix((model || 'gemini-3-pro-image-preview').trim().replace(/^models\//, ''));
  const alias = MODEL_ALIASES[cleanModel.toLowerCase()];
  if (alias) {
    return alias;
  }

  const compact = compactModelKey(cleanModel);
  if (compact === 'nanobanana2' || compact === 'gemini3.1flashimage' || compact === 'gemini31flashimage') {
    return 'gemini-3.1-flash-image';
  }
  if (compact === 'gemini3.1flashimagepreview' || compact === 'gemini31flashimagepreview') {
    return 'gemini-3.1-flash-image-preview';
  }
  if (compact === 'nanobananapro' || compact === 'gemini3proimage') {
    return 'gemini-3-pro-image';
  }
  if (compact === 'gemini3proimagepreview') {
    return 'gemini-3-pro-image-preview';
  }
  if (compact === 'nanobanana' || compact === 'gemini2.5flashimage' || compact === 'gemini25flashimage') {
    return 'gemini-2.5-flash-image';
  }

  return cleanModel;
}

function resolveLocalGeminiProxyBaseUrl(baseUrl: string) {
  if (typeof window === 'undefined') {
    return undefined;
  }

  const isLocalApp = window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost';
  if (!isLocalApp) {
    return undefined;
  }

  try {
    const url = new URL(baseUrl);
    if (url.hostname !== 'generativelanguage.googleapis.com') {
      return undefined;
    }
    const basePath = url.pathname.replace(/^\/+|\/+$/g, '');
    return `${GEMINI_PROXY_PREFIX}${basePath ? `/${basePath}` : ''}`;
  } catch {
    return undefined;
  }
}

function findInlineImage(payload: GeminiPayload) {
  const parts = payload.candidates?.flatMap((candidate) => candidate.content?.parts ?? []) ?? [];
  for (const part of parts) {
    const inlineData = part.inlineData;
    if (inlineData?.data) {
      return {
        data: inlineData.data,
        mimeType: inlineData.mimeType || 'image/png',
      };
    }

    const inlineDataSnake = part.inline_data;
    if (inlineDataSnake?.data) {
      return {
        data: inlineDataSnake.data,
        mimeType: inlineDataSnake.mime_type || 'image/png',
      };
    }
  }

  return null;
}

function dataUrlToInlineData(dataUrl: string, fallbackMimeType: string) {
  const match = dataUrl.match(/^data:([^;,]+);base64,(.+)$/);
  if (!match) {
    return undefined;
  }

  return {
    inlineData: {
      mimeType: match[1] || fallbackMimeType,
      data: match[2],
    },
  };
}

function isInlineDataPart(part: ReturnType<typeof dataUrlToInlineData>): part is NonNullable<ReturnType<typeof dataUrlToInlineData>> {
  return Boolean(part);
}

function extractText(payload: GeminiPayload) {
  return payload.candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? '')
    .join('')
    .trim();
}

function toGeminiRole(role: LLMMessage['role']) {
  return role === 'assistant' ? 'model' : 'user';
}

function messageText(message: LLMMessage) {
  return message.content.trim();
}

function messageParts(message: LLMMessage) {
  return [
    messageText(message) ? { text: messageText(message) } : undefined,
    ...(message.images ?? []).map((image) => dataUrlToInlineData(image.dataUrl, image.mimeType)),
  ].filter(Boolean) as Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>;
}

function extractGeminiError(payload: unknown, fallback: string) {
  if (payload && typeof payload === 'object' && 'error' in payload) {
    const error = payload.error;
    if (error && typeof error === 'object' && 'message' in error) {
      return String(error.message);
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
    `Gemini API returned a non-JSON response (HTTP ${response.status}, ${contentType}).`,
    'Check whether this Base URL is a native Gemini endpoint or an OpenAI-compatible gateway.',
    preview ? `Response starts with: ${preview}` : undefined,
  ].filter(Boolean).join(' ');
}

function parseGeminiPayload(text: string, response: Response) {
  if (!text) {
    return { ok: true as const, payload: {} as GeminiPayload };
  }
  try {
    return { ok: true as const, payload: JSON.parse(text) as GeminiPayload };
  } catch {
    return { ok: false as const, error: nonJsonResponseMessage(response, text) };
  }
}

function shouldUseResponseFormatImage(model: string) {
  const cleanModel = normalizeGeminiImageModel(model).toLowerCase();
  return cleanModel.includes('-image');
}

function supportsImageSize(model: string) {
  const cleanModel = normalizeGeminiImageModel(model).toLowerCase();
  return cleanModel === 'gemini-3-pro-image' ||
    cleanModel === 'gemini-3-pro-image-preview' ||
    cleanModel === 'gemini-3.1-flash-image' ||
    cleanModel === 'gemini-3.1-flash-image-preview';
}

function shouldRetryWithLegacyImageConfig(errorMessage?: string) {
  if (!errorMessage) {
    return false;
  }

  return /(responseFormat|response_format|unknown field|invalid json payload|unrecognized|unsupported)/i.test(errorMessage);
}

function describeFetchError(error: unknown, context: 'text' | 'image') {
  if (error instanceof Error && error.name === 'AbortError') {
    return context === 'image'
      ? 'Request timed out. The Gemini image API did not return an image in time.'
      : 'Request timed out. The Gemini API did not return a text response in time.';
  }

  if (error instanceof TypeError && /failed to fetch/i.test(error.message)) {
    return context === 'image'
      ? 'Image request was interrupted before a readable response was returned. This is usually a browser/network/proxy failure, a 4K generation timeout, a gateway CORS response issue, or an incompatible image payload shape.'
      : 'Request was interrupted before a readable response was returned. This is usually a browser/network/proxy failure or a gateway CORS response issue.';
  }

  return error instanceof Error ? error.message : `Unknown ${context} request error.`;
}

function createTimeoutSignal(timeoutMs = 45000, externalSignal?: AbortSignal) {
  const controller = new AbortController();
  const abort = () => {
    const reason = externalSignal && 'reason' in externalSignal
      ? (externalSignal as AbortSignal & { reason?: unknown }).reason
      : undefined;
    controller.abort(reason);
  };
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

function createGeminiImageBody(
  input: GenerateImageInput,
  referenceParts: Array<{ inlineData: { mimeType: string; data: string } }>,
  mode: GeminiImagePayloadMode,
) {
  const imageOptions = {
    ...(input.aspectRatio && input.aspectRatio !== 'auto' ? { aspectRatio: input.aspectRatio } : {}),
    ...(supportsImageSize(input.model ?? '') ? { imageSize: input.imageSize ?? '2K' } : {}),
  };

  return {
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: input.maskImage
              ? [
                  input.prompt,
                  '',
                  '[Local edit mask]',
                  'A PNG edit mask is attached after the source image. The transparent area marks the region to change. Keep opaque/unmasked areas visually unchanged unless the prompt explicitly requires a natural transition.',
                ].join('\n')
              : input.prompt,
          },
          ...referenceParts,
        ],
      },
    ],
    generationConfig: {
      responseModalities: ['TEXT', 'IMAGE'],
      ...(mode === 'responseFormat'
        ? { responseFormat: { image: imageOptions } }
        : { imageConfig: imageOptions }),
    },
  };
}

async function postGeminiImage(
  input: GenerateImageInput,
  model: string,
  referenceParts: Array<{ inlineData: { mimeType: string; data: string } }>,
  mode: GeminiImagePayloadMode,
) {
  const { signal, cleanup } = createTimeoutSignal(
    input.imageSize === '4K' ? 300000 : input.referenceImages?.length || input.maskImage ? 180000 : 120000,
    input.signal,
  );
  try {
    const response = await fetch(resolveGeminiUrl(input.baseUrl, model), {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': input.apiKey,
      },
      body: JSON.stringify(createGeminiImageBody({ ...input, model }, referenceParts, mode)),
    });

    const text = await response.text();
    let payload: GeminiPayload | Record<string, never> = {};
    try {
      payload = text ? JSON.parse(text) as GeminiPayload : {};
    } catch {
      payload = {};
    }

    return { response, payload, text };
  } finally {
    cleanup();
  }
}

export async function callGemini(input: CallLLMInput): Promise<CallLLMResult> {
  if (!input.apiKey.trim()) {
    return { ok: false, error: 'API Key is required.' };
  }

  if (!input.model.trim()) {
    return { ok: false, error: 'Model is required.' };
  }

  const systemText = input.messages
    .filter((message) => message.role === 'system')
    .map(messageText)
    .join('\n\n')
    .trim();
  const contents = input.messages
    .filter((message) => message.role !== 'system')
    .map((message) => ({
      role: toGeminiRole(message.role),
      parts: messageParts(message),
    }));

  let cleanupTimeout: (() => void) | undefined;
  try {
    const { signal, cleanup } = createTimeoutSignal(input.timeoutMs, input.signal);
    cleanupTimeout = cleanup;
    const response = await fetch(resolveGeminiUrl(input.baseUrl, input.model), {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': input.apiKey,
      },
      body: JSON.stringify({
        contents,
        systemInstruction: systemText ? { parts: [{ text: systemText }] } : undefined,
        generationConfig: {
          temperature: input.temperature ?? 0.3,
          maxOutputTokens: input.maxTokens ?? 512,
        },
      }),
    });
    cleanupTimeout();
    cleanupTimeout = undefined;

    const text = await response.text();
    const parsed = parseGeminiPayload(text, response);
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
        error: extractGeminiError(payload, `Request failed with ${response.status}`),
        raw: payload,
      };
    }

    const content = extractText(payload);

    return {
      ok: true,
      content: content || JSON.stringify(payload, null, 2),
      raw: payload,
    };
  } catch (error) {
    cleanupTimeout?.();
    return {
      ok: false,
      error: input.signal?.aborted ? '请求已取消。' : describeFetchError(error, 'text'),
    };
  }
}

export async function generateGeminiImage(input: GenerateImageInput): Promise<GenerateImageResult> {
  if (!input.apiKey.trim()) {
    return { ok: false, error: 'Gemini API Key is required.' };
  }

  if (!input.prompt.trim()) {
    return { ok: false, error: 'Image prompt is required.' };
  }

  if (input.signal?.aborted) {
    return { ok: false, model: input.model, error: '请求已取消。' };
  }

  const model = normalizeGeminiImageModel(input.model);
  const referenceImages = [
    ...(input.referenceImages ?? []),
    ...(input.maskImage ? [input.maskImage] : []),
  ];
  const referenceParts = referenceImages
    .map((image) => dataUrlToInlineData(image.dataUrl, image.mimeType))
    .filter(isInlineDataPart);

  try {
    const preferredPayloadMode: GeminiImagePayloadMode = shouldUseResponseFormatImage(model)
      ? 'responseFormat'
      : 'imageConfig';
    let { response, payload } = await postGeminiImage(input, model, referenceParts, preferredPayloadMode);

    if (!response.ok) {
      const errorMessage = extractGeminiError(payload, `Request failed with ${response.status}`);
      if (preferredPayloadMode === 'responseFormat' && shouldRetryWithLegacyImageConfig(errorMessage)) {
        const fallbackResult = await postGeminiImage(input, model, referenceParts, 'imageConfig');
        response = fallbackResult.response;
        payload = fallbackResult.payload;
      }
    }

    if (!response.ok) {
      return {
        ok: false,
        error: extractGeminiError(payload, `Request failed with ${response.status}`),
        raw: payload,
      };
    }

    const image = findInlineImage(payload);
    if (!image) {
      return {
        ok: false,
        error: 'Gemini response did not include image data.',
        text: extractText(payload),
        raw: payload,
      };
    }

    return {
      ok: true,
      imageDataUrl: `data:${image.mimeType};base64,${image.data}`,
      mimeType: image.mimeType,
      text: extractText(payload),
      raw: payload,
    };
  } catch (error) {
    return {
      ok: false,
      error: input.signal?.aborted ? '请求已取消。' : describeFetchError(error, 'image'),
    };
  }
}
