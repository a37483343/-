import type { ImageGenerationSize } from '../services/llm';
import { managedAiPointsForModel } from '../services/managedAiPricing';

export interface ImageGenerationCreditInput {
  count: number;
  imageSize?: ImageGenerationSize;
  model?: string;
  providerId?: string;
}

export interface ImageGenerationCreditEstimate {
  count: number;
  totalCredits: number;
  unitCredits: number;
}

const BASE_IMAGE_CREDITS = 8;

function modelCreditMultiplier(model?: string) {
  const normalized = (model ?? '').trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (/(flash|fast|mini|turbo|lite)/.test(normalized)) return 0.75;
  if (/(ultra|max|quality|hd)/.test(normalized)) return 1.25;
  return 1;
}

function sizeCreditMultiplier(imageSize?: ImageGenerationSize) {
  if (imageSize === '1K') return 0.75;
  if (imageSize === '4K') return 1.5;
  return 1;
}

export function estimateImageGenerationCredits({
  count,
  imageSize,
  model,
  providerId,
}: ImageGenerationCreditInput): ImageGenerationCreditEstimate {
  const normalizedCount = Math.max(1, Math.round(Number(count) || 1));
  const managedUnitCredits = providerId === 'platform-managed-image'
    ? managedAiPointsForModel(model)
    : undefined;
  const unitCredits = managedUnitCredits ?? Math.max(
      1,
      Math.round(BASE_IMAGE_CREDITS * modelCreditMultiplier(model) * sizeCreditMultiplier(imageSize)),
    );

  return {
    count: normalizedCount,
    unitCredits,
    totalCredits: unitCredits * normalizedCount,
  };
}
