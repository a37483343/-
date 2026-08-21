import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GenerateImageInput, GenerateImageResult } from './llm';
import type { ImageProviderConfig } from '../types';

const mockState = vi.hoisted(() => ({
  handler: undefined as undefined | ((input: GenerateImageInput) => GenerateImageResult | Promise<GenerateImageResult>),
  calls: [] as GenerateImageInput[],
}));

vi.mock('./llm', () => ({
  generateGeminiImage: vi.fn(async (input: GenerateImageInput) => {
    mockState.calls.push(input);
    return mockState.handler?.(input) ?? { ok: false, error: 'Missing test handler.' };
  }),
  generateOpenAIChatImage: vi.fn(),
  generateOpenAIImage: vi.fn(),
  isOpenAIImageModel: vi.fn(() => false),
  normalizeOpenAIImageModel: vi.fn((model: string) => model),
  openAIImageSizeForModel: vi.fn((_model: string, imageSize?: string) => imageSize),
  resolveOpenAIImageGenerationInputDimensions: vi.fn(() => undefined),
}));

import { generateImagesByCount } from './imageGeneration';

const provider: ImageProviderConfig = {
  id: 'batch-test-provider',
  label: 'Batch test provider',
  type: 'gemini',
  baseUrl: 'https://example.test',
  apiKey: 'test-key',
  model: 'test-image-model',
  modelList: ['test-image-model'],
};

function successImage(input: GenerateImageInput): GenerateImageResult {
  return {
    ok: true,
    model: input.model,
    images: [{
      dataUrl: `mock://${input.requestId}`,
      mimeType: 'image/png',
    }],
  };
}

describe('generateImagesByCount', () => {
  beforeEach(() => {
    mockState.calls = [];
    mockState.handler = undefined;
  });

  it('runs the requested number of independent image requests', async () => {
    mockState.handler = successImage;

    const result = await generateImagesByCount(provider, {
      prompt: 'Generate four visual alternatives.',
      model: provider.model,
      count: 4,
    });

    expect(result.ok).toBe(true);
    expect(result.partial).toBe(false);
    expect(result.requestedCount).toBe(4);
    expect(result.completedCount).toBe(4);
    expect(result.images).toHaveLength(4);
    expect(mockState.calls).toHaveLength(4);
    expect(new Set(mockState.calls.map((call) => call.requestId)).size).toBe(4);
    expect(mockState.calls.every((call) => call.count === 1)).toBe(true);
  });

  it('honors the requested batch concurrency for multi-image requests', async () => {
    let activeRequests = 0;
    let maxActiveRequests = 0;
    mockState.handler = async (input) => {
      activeRequests += 1;
      maxActiveRequests = Math.max(maxActiveRequests, activeRequests);
      await new Promise((resolve) => setTimeout(resolve, 10));
      activeRequests -= 1;
      return successImage(input);
    };

    const result = await generateImagesByCount(provider, {
      prompt: 'Generate four visual alternatives.',
      model: provider.model,
      count: 4,
      batchConcurrency: 4,
    });

    expect(result.ok).toBe(true);
    expect(result.completedCount).toBe(4);
    expect(mockState.calls).toHaveLength(4);
    expect(maxActiveRequests).toBe(4);
  });

  it('keeps exactly one output when a gateway over-returns a single-image request', async () => {
    mockState.handler = (input) => ({
      ok: true,
      model: input.model,
      images: [
        { dataUrl: 'mock://accepted', mimeType: 'image/png' },
        { dataUrl: 'mock://extra', mimeType: 'image/png' },
      ],
    });

    const result = await generateImagesByCount(provider, {
      prompt: 'Generate one product image.',
      model: provider.model,
      count: 1,
    });

    expect(result.requestedCount).toBe(1);
    expect(result.completedCount).toBe(1);
    expect(result.images).toHaveLength(1);
    expect(result.images?.[0].dataUrl).toBe('mock://accepted');
    expect(result.imageDataUrl).toBe('mock://accepted');
  });

  it('serially recovers outputs rejected during the concurrent pass', async () => {
    mockState.handler = (input) => {
      if (input.requestId?.includes(':recovery:')) return successImage(input);
      return input.requestId?.endsWith(':1')
        ? successImage(input)
        : { ok: false, model: input.model, error: 'Provider only permits one active request.' };
    };

    const result = await generateImagesByCount(provider, {
      prompt: 'Generate four visual alternatives.',
      model: provider.model,
      count: 4,
    });

    expect(result.ok).toBe(true);
    expect(result.partial).toBe(false);
    expect(result.completedCount).toBe(4);
    expect(result.images).toHaveLength(4);
    expect(mockState.calls.filter((call) => call.requestId?.includes(':recovery:'))).toHaveLength(3);
  });

  it('reports an incomplete count instead of silently treating one image as the full batch', async () => {
    mockState.handler = (input) => input.requestId?.includes(':initial:0:1')
      ? successImage(input)
      : { ok: false, model: input.model, error: 'Image request rejected.' };

    const result = await generateImagesByCount(provider, {
      prompt: 'Generate four visual alternatives.',
      model: provider.model,
      count: 4,
    });

    expect(result.ok).toBe(true);
    expect(result.partial).toBe(true);
    expect(result.requestedCount).toBe(4);
    expect(result.completedCount).toBe(1);
    expect(result.images).toHaveLength(1);
    expect(result.error).toContain('2/4 failed');
  });
});
