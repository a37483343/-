import { generateGeminiImage } from './llm';
import type { GenerateImageInput, GenerateImageResult } from './llm';
import type { ImageProviderConfig } from '../types';

const IMAGE_TEST_PROMPT = 'API connection test image: one simple green check mark on a plain white background, no text.';

export async function generateImage(provider: ImageProviderConfig, input: Omit<GenerateImageInput, 'baseUrl' | 'apiKey'>) {
  const request = {
    ...input,
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    model: input.model || provider.model,
  };

  return generateGeminiImage(request);
}

export async function testImageProvider(provider: ImageProviderConfig): Promise<GenerateImageResult> {
  return generateImage(provider, {
    prompt: IMAGE_TEST_PROMPT,
    model: provider.model,
    aspectRatio: '1:1',
    imageSize: '1K',
    count: 1,
  });
}
