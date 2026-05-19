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

function normalizeBaseUrl(baseUrl: string) {
  return baseUrl.trim().replace(/\/+$/, '');
}

function resolveGeminiUrl(baseUrl: string, model: string) {
  const normalized = normalizeBaseUrl(baseUrl || 'https://generativelanguage.googleapis.com/v1beta');
  const cleanModel = model.trim().replace(/^models\//, '');
  return `${normalized}/models/${encodeURIComponent(cleanModel)}:generateContent`;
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

function extractText(payload: GeminiPayload) {
  return payload.candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? '')
    .join('')
    .trim();
}

function toGeminiRole(role: LLMMessage['role']) {
  return role === 'assistant' ? 'model' : 'user';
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

function createTimeoutSignal(timeoutMs = 45000) {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
  return { signal: controller.signal, timeoutId };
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
    .map((message) => message.content)
    .join('\n\n')
    .trim();
  const contents = input.messages
    .filter((message) => message.role !== 'system')
    .map((message) => ({
      role: toGeminiRole(message.role),
      parts: [{ text: message.content }],
    }));

  try {
    const { signal, timeoutId } = createTimeoutSignal(input.timeoutMs);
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
    window.clearTimeout(timeoutId);

    const text = await response.text();
    const payload = (text ? JSON.parse(text) : {}) as GeminiPayload;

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
    return {
      ok: false,
      error: error instanceof Error && error.name === 'AbortError'
        ? 'Request timed out. The Gemini API did not return a text response in time.'
        : error instanceof Error ? error.message : 'Unknown request error.',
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

  const model = input.model?.trim() || 'gemini-3-pro-image-preview';
  const referenceParts = (input.referenceImages ?? [])
    .map((image) => dataUrlToInlineData(image.dataUrl, image.mimeType))
    .filter(Boolean);

  try {
    const { signal, timeoutId } = createTimeoutSignal(60000);
    const response = await fetch(resolveGeminiUrl(input.baseUrl, model), {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': input.apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { text: input.prompt },
              ...referenceParts,
            ],
          },
        ],
        generationConfig: {
          responseModalities: ['TEXT', 'IMAGE'],
          imageConfig: {
            aspectRatio: input.aspectRatio ?? '16:9',
            imageSize: input.imageSize ?? '2K',
          },
        },
      }),
    });
    window.clearTimeout(timeoutId);

    const text = await response.text();
    const payload = (text ? JSON.parse(text) : {}) as GeminiPayload;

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
      error: error instanceof Error && error.name === 'AbortError'
        ? 'Request timed out. The Gemini image API did not return an image in time.'
        : error instanceof Error ? error.message : 'Unknown image generation error.',
    };
  }
}
