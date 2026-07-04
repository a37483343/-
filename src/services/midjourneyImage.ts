import type { GenerateImageInput, GenerateImageResult } from './llm';
import {
  dataUrlMimeType,
  imageRequestAbortMessage,
  imageRequestAbortResult,
  type NormalizedImage,
} from './imageGenerationUtils';

interface MidjourneySubmitResponse {
  code?: number;
  description?: string;
  result?: string | string[];
}

interface MidjourneyTaskImageObject {
  url?: string;
}

interface MidjourneyTaskResponse {
  id?: string;
  action?: string;
  prompt?: string;
  promptEn?: string;
  description?: string;
  imageUrl?: string;
  videoUrl?: string;
  status?: string;
  progress?: string;
  failReason?: string;
  imageUrls?: Array<string | MidjourneyTaskImageObject>;
}

const MIDJOURNEY_SUBMIT_SUCCESS_CODES = new Set([1, 21, 22]);
const MIDJOURNEY_FAILURE_STATUSES = new Set(['FAILURE', 'CANCEL']);
const MIDJOURNEY_SUCCESS_STATUS = 'SUCCESS';
const MIDJOURNEY_DEFAULT_MODE = 'FAST';
const MIDJOURNEY_POLL_INTERVAL_MS = 3500;
const MIDJOURNEY_TIMEOUT_MS = 420000;
const MIDJOURNEY_IMAGE_DOWNLOAD_TIMEOUT_MS = 60000;

function normalizeBaseUrl(baseUrl: string) {
  return baseUrl.trim().replace(/\/+$/, '');
}

function isLocalApp() {
  return typeof window !== 'undefined' &&
    (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost');
}

function resolveMidjourneyBaseUrl(baseUrl: string) {
  const normalized = normalizeBaseUrl(baseUrl);
  if (!isLocalApp()) {
    return normalized;
  }

  try {
    const url = new URL(normalized);
    if (url.hostname === 'td.geeknow.top') {
      const path = url.pathname.replace(/^\/+|\/+$/g, '');
      return `/__tengda-ai${path ? `/${path}` : ''}`;
    }
  } catch {
    // Keep the manually-entered value when it is not a fully qualified URL.
  }
  return normalized;
}

function joinUrl(baseUrl: string, path: string) {
  const normalized = resolveMidjourneyBaseUrl(baseUrl);
  return normalized ? `${normalized}${path}` : path;
}

function normalizeBearerToken(apiKey: string) {
  return apiKey
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .trim()
    .replace(/^authorization\s*:\s*/i, '')
    .replace(/^bearer\s+/i, '')
    .trim()
    .replace(/^['"]|['"]$/g, '');
}

function abortableDelay(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    let timeoutId: number | undefined;
    const abort = () => {
      if (timeoutId !== undefined) {
        window.clearTimeout(timeoutId);
      }
      resolve();
    };
    timeoutId = window.setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', abort, { once: true });
  });
}

function parseJsonPayload<T>(text: string, fallback: T): T {
  if (!text.trim()) {
    return fallback;
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read Midjourney image data.'));
    reader.readAsDataURL(blob);
  });
}

function createTimeoutSignal(timeoutMs: number, externalSignal?: AbortSignal) {
  const controller = new AbortController();
  const abort = () => {
    const reason = externalSignal && 'reason' in externalSignal
      ? (externalSignal as AbortSignal & { reason?: unknown }).reason
      : undefined;
    controller.abort(reason);
  };
  if (externalSignal?.aborted) {
    abort();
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

function midjourneyErrorMessage(payload: unknown, fallback: string) {
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    if (typeof record.description === 'string' && record.description.trim()) {
      return record.description.trim();
    }
    if (typeof record.message === 'string' && record.message.trim()) {
      return record.message.trim();
    }
    if (typeof record.error === 'string' && record.error.trim()) {
      return record.error.trim();
    }
  }
  return fallback;
}

function midjourneyModeForModel(model?: string) {
  const clean = (model ?? '').toLowerCase();
  if (clean.includes('relax')) {
    return 'RELAX';
  }
  if (clean.includes('turbo')) {
    return 'TURBO';
  }
  return MIDJOURNEY_DEFAULT_MODE;
}

function midjourneyPromptForModel(input: GenerateImageInput) {
  const prompt = input.prompt.trim();
  const model = (input.model ?? '').trim().toLowerCase();
  if (model === 'niji-v6' && !/\s--niji\b/i.test(prompt)) {
    return `${prompt} --niji 6`;
  }
  if (model === 'midjourney-v6.1' && !/\s--v\b/i.test(prompt)) {
    return `${prompt} --v 6.1`;
  }
  if (model === 'midjourney-v6' && !/\s--v\b/i.test(prompt)) {
    return `${prompt} --v 6`;
  }
  return prompt;
}

type MidjourneySubmitResult =
  | { submitted: true; taskId: string; raw: MidjourneySubmitResponse }
  | { submitted: false; result: GenerateImageResult };

async function submitMidjourneyImagine(input: GenerateImageInput): Promise<MidjourneySubmitResult> {
  const response = await fetch(joinUrl(input.baseUrl, '/mj/submit/imagine'), {
    method: 'POST',
    signal: input.signal,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${normalizeBearerToken(input.apiKey)}`,
    },
    body: JSON.stringify({
      mode: midjourneyModeForModel(input.model),
      prompt: midjourneyPromptForModel(input),
      base64Array: (input.referenceImages ?? []).slice(0, 5).map((image) => image.dataUrl),
      state: '',
      notifyHook: '',
    }),
  });
  const text = await response.text();
  const payload = parseJsonPayload<MidjourneySubmitResponse>(text, {});

  if (!response.ok) {
    return {
      submitted: false,
      result: {
        ok: false,
        model: input.model,
        error: midjourneyErrorMessage(payload, `Midjourney submit failed with HTTP ${response.status}.`),
        raw: payload,
      },
    };
  }

  const taskId = typeof payload.result === 'string' ? payload.result.trim() : '';
  if (!MIDJOURNEY_SUBMIT_SUCCESS_CODES.has(payload.code ?? 0) || !taskId) {
    return {
      submitted: false,
      result: {
        ok: false,
        model: input.model,
        error: midjourneyErrorMessage(payload, 'Midjourney did not return a task id.'),
        raw: payload,
      },
    };
  }

  return { submitted: true, taskId, raw: payload };
}

function imagesFromMidjourneyTask(task: MidjourneyTaskResponse): NormalizedImage[] {
  const imageUrls = [
    task.imageUrl,
    ...(task.imageUrls ?? []).map((image) => (
      typeof image === 'string' ? image : image.url
    )),
  ];
  const seen = new Set<string>();
  return imageUrls
    .map((url) => (url ?? '').trim())
    .filter(Boolean)
    .filter((url) => {
      const key = url.toLowerCase();
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    })
    .map((url) => ({
      dataUrl: url,
      mimeType: dataUrlMimeType(url, 'image/png'),
    }));
}

function readImageDimensions(dataUrl: string): Promise<{ width: number; height: number } | undefined> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || typeof window.Image === 'undefined') {
      resolve(undefined);
      return;
    }
    const image = new window.Image();
    let settled = false;
    let timeoutId: number | undefined;
    const finish = (dimensions?: { width: number; height: number }) => {
      if (settled) {
        return;
      }
      settled = true;
      if (timeoutId !== undefined) {
        window.clearTimeout(timeoutId);
      }
      image.onload = null;
      image.onerror = null;
      resolve(dimensions);
    };
    timeoutId = window.setTimeout(() => finish(undefined), 15000);
    image.onload = () => {
      const width = image.naturalWidth || image.width;
      const height = image.naturalHeight || image.height;
      finish(width && height ? { width, height } : undefined);
    };
    image.onerror = () => finish(undefined);
    image.src = dataUrl;
  });
}

async function inlineMidjourneyImage(image: NormalizedImage, signal?: AbortSignal): Promise<NormalizedImage> {
  if (!/^https?:\/\//i.test(image.dataUrl)) {
    return image;
  }

  const { signal: timeoutSignal, cleanup } = createTimeoutSignal(MIDJOURNEY_IMAGE_DOWNLOAD_TIMEOUT_MS, signal);
  try {
    const response = await fetch(image.dataUrl, { signal: timeoutSignal });
    if (!response.ok) {
      throw new Error(`Midjourney image download failed with HTTP ${response.status}.`);
    }
    const blob = await response.blob();
    const mimeType = blob.type || image.mimeType || 'image/png';
    const dataUrl = await blobToDataUrl(blob);
    const dimensions = await readImageDimensions(dataUrl);
    return {
      ...image,
      dataUrl,
      mimeType,
      width: dimensions?.width,
      height: dimensions?.height,
      sourceWidth: dimensions?.width,
      sourceHeight: dimensions?.height,
      finalWidth: dimensions?.width,
      finalHeight: dimensions?.height,
      postProcessed: false,
    };
  } catch {
    return image;
  } finally {
    cleanup();
  }
}

async function inlineMidjourneyImages(images: NormalizedImage[], signal?: AbortSignal) {
  return Promise.all(images.map((image) => inlineMidjourneyImage(image, signal)));
}

async function fetchMidjourneyTask(input: GenerateImageInput, taskId: string) {
  const response = await fetch(joinUrl(input.baseUrl, `/mj/task/${encodeURIComponent(taskId)}/fetch`), {
    method: 'GET',
    signal: input.signal,
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${normalizeBearerToken(input.apiKey)}`,
    },
  });
  const text = await response.text();
  const payload = parseJsonPayload<MidjourneyTaskResponse>(text, {});
  if (!response.ok) {
    throw new Error(midjourneyErrorMessage(payload, `Midjourney task fetch failed with HTTP ${response.status}.`));
  }
  return payload;
}

async function pollMidjourneyTask(input: GenerateImageInput, taskId: string) {
  const deadline = Date.now() + MIDJOURNEY_TIMEOUT_MS;
  let lastTask: MidjourneyTaskResponse | undefined;

  while (Date.now() < deadline) {
    if (input.signal?.aborted) {
      return {
        ok: false,
        model: input.model,
        error: imageRequestAbortMessage(input.signal),
        raw: lastTask,
      } satisfies GenerateImageResult;
    }

    const task = await fetchMidjourneyTask(input, taskId);
    lastTask = task;
    const status = (task.status ?? '').toUpperCase();
    if (status === MIDJOURNEY_SUCCESS_STATUS) {
      const images = await inlineMidjourneyImages(imagesFromMidjourneyTask(task), input.signal);
      if (!images.length) {
        return {
          ok: false,
          model: input.model,
          error: 'Midjourney task succeeded but did not include imageUrl/imageUrls.',
          raw: task,
        } satisfies GenerateImageResult;
      }

      return {
        ok: true,
        model: input.model,
        imageDataUrl: images[0].dataUrl,
        images,
        mimeType: images[0].mimeType,
        text: task.promptEn || task.description || task.prompt,
        raw: task,
      } satisfies GenerateImageResult;
    }

    if (MIDJOURNEY_FAILURE_STATUSES.has(status)) {
      return {
        ok: false,
        model: input.model,
        error: task.failReason || task.description || `Midjourney task ${status.toLowerCase()}.`,
        raw: task,
      } satisfies GenerateImageResult;
    }

    await abortableDelay(MIDJOURNEY_POLL_INTERVAL_MS, input.signal);
  }

  return {
    ok: false,
    model: input.model,
    error: `Midjourney task timed out after ${Math.round(MIDJOURNEY_TIMEOUT_MS / 1000)} seconds.`,
    raw: lastTask,
  } satisfies GenerateImageResult;
}

export async function generateMidjourneyImage(input: GenerateImageInput): Promise<GenerateImageResult> {
  if (!input.baseUrl.trim()) {
    return { ok: false, error: 'Midjourney Base URL is required.' };
  }

  if (!input.apiKey.trim()) {
    return { ok: false, error: 'Midjourney API Key is required.' };
  }

  if (!input.prompt.trim()) {
    return { ok: false, error: 'Image prompt is required.' };
  }

  const aborted = imageRequestAbortResult(input);
  if (aborted) {
    return aborted;
  }

  try {
    const submitted = await submitMidjourneyImagine(input);
    if (!submitted.submitted) {
      return submitted.result;
    }
    const result = await pollMidjourneyTask(input, submitted.taskId);
    return {
      ...result,
      requestedModel: input.model,
      routedModel: submitted.taskId,
      raw: {
        submit: submitted.raw,
        task: result.raw,
      },
    };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      return {
        ok: false,
        model: input.model,
        error: input.signal?.aborted ? imageRequestAbortMessage(input.signal) : 'Midjourney request was cancelled or timed out.',
      };
    }
    if (error instanceof TypeError && /failed to fetch|networkerror|load failed/i.test(error.message)) {
      return {
        ok: false,
        model: input.model,
        error: 'Midjourney request failed in the browser. Check the Base URL, network access, and whether the gateway allows browser CORS requests.',
      };
    }
    return {
      ok: false,
      model: input.model,
      error: error instanceof Error ? error.message : 'Unknown Midjourney image generation error.',
    };
  }
}
