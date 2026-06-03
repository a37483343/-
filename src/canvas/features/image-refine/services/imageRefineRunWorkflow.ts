import type { GenerateImageInput, ImageGenerationSize } from '../../../../services/llm';
import type { CanvasGenerationConfig, ImageProviderConfig } from '../../../../types';
import {
  canonicalImageEditModel,
  type ImageEditMode,
} from '../domain/imageRefineProvider';
import {
  composeImageEditLayers,
  type ComposedImageEditLayer,
  type ImageEditLayerAsset,
} from './layerComposer';
import { createOpenAIEditMaskFromPaint } from './maskCanvas';

export type ImageRefineRunGenerateInput = Omit<GenerateImageInput, 'baseUrl' | 'apiKey' | 'providerType'>;

export interface PrepareImageRefineRunGenerationInput {
  layerAssets: ImageEditLayerAsset[];
  provider: ImageProviderConfig;
  requestPrompt: string;
  selectedModel?: string;
  aspectRatio: CanvasGenerationConfig['aspectRatio'];
  imageSize: ImageGenerationSize;
  editMode: ImageEditMode;
  maskPaintDataUrl?: string;
  nodeTitle?: string;
}

export interface PreparedImageRefineRunGeneration {
  composed: ComposedImageEditLayer;
  maskImage?: NonNullable<ImageRefineRunGenerateInput['maskImage']>;
  model: string;
  generateInput: ImageRefineRunGenerateInput;
}

export async function prepareImageRefineRunGeneration(
  input: PrepareImageRefineRunGenerationInput,
): Promise<PreparedImageRefineRunGeneration> {
  const composed = await composeImageEditLayers(input.layerAssets);
  const maskImage = input.editMode !== 'whole' && input.maskPaintDataUrl
    ? {
        name: 'edit-mask.png',
        mimeType: 'image/png' as const,
        dataUrl: await createOpenAIEditMaskFromPaint({
          paintDataUrl: input.maskPaintDataUrl,
          width: composed.width,
          height: composed.height,
        }),
      }
    : undefined;
  const model = canonicalImageEditModel(input.provider, input.selectedModel || input.provider.model, input.imageSize);

  return {
    composed,
    maskImage,
    model,
    generateInput: {
      prompt: input.requestPrompt,
      model,
      aspectRatio: input.aspectRatio,
      imageSize: input.imageSize,
      count: 1,
      outputFit: 'cover',
      editMode: input.editMode,
      maskImage,
      referenceImages: [{
        name: `${input.nodeTitle || 'image'}-composition.png`,
        mimeType: composed.mimeType,
        dataUrl: composed.dataUrl,
      }],
    },
  };
}
