import { generateImagesByCount } from '../../services/imageGeneration';
import { fixedAspectRatioFromDimensions } from '../../services/imageAspectRatios';
import type { CanvasImageEditRevision, CanvasNodeData, CanvasPoint, CanvasNodeType, ImageProviderConfig } from '../../types';
import {
  createAssetId,
  ensureImageAssetPreview,
  getImageAsset,
  saveImageAsset,
  type ImageAssetRecord,
} from '../../utils/assetRepository';
import { withImageFileExtension } from '../../utils/imageAssetNaming';
import { renderAnnotatedImageReference } from './renderAnnotatedImage';
import { placementForAnnotatedPlaceholder, placementForAnnotatedResult } from './resultPlacement';

interface RunAnnotatedImageEditOptions {
  sourceNode: CanvasNodeData;
  sourceAssetId?: string;
  nodes: CanvasNodeData[];
  imageProviders: ImageProviderConfig[];
  activeImageProviderId?: string;
  addNode: (type: CanvasNodeType, position: CanvasPoint, patch?: Partial<CanvasNodeData>) => CanvasNodeData;
  updateNode: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
  selectNodes: (ids: string[]) => void;
  signal?: AbortSignal;
}

export interface RunAnnotatedImageEditResult {
  sourceAsset: ImageAssetRecord;
  annotatedReference: ImageAssetRecord;
  resultAsset: ImageAssetRecord;
  resultNode: CanvasNodeData;
}

function firstGeneratedImage(result: Awaited<ReturnType<typeof generateImagesByCount>>) {
  if (result.images?.length) {
    return result.images[0];
  }
  if (result.imageDataUrl) {
    return {
      dataUrl: result.imageDataUrl,
      mimeType: result.mimeType ?? 'image/png',
      width: result.width,
      height: result.height,
    };
  }
  return undefined;
}

function activeImageProvider(providers: ImageProviderConfig[], activeImageProviderId?: string) {
  return providers.find((provider) => provider.id === activeImageProviderId) ?? providers[0];
}

function revisionPrompt(annotationPrompt: string) {
  return [
    annotationPrompt,
    '',
    'Output only the revised clean image. Keep the result suitable for direct side-by-side comparison with the source image.',
  ].join('\n');
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Unknown error';
}

export async function runAnnotatedImageEdit({
  sourceNode,
  sourceAssetId,
  nodes,
  imageProviders,
  activeImageProviderId,
  addNode,
  updateNode,
  selectNodes,
  signal,
}: RunAnnotatedImageEditOptions): Promise<RunAnnotatedImageEditResult> {
  const annotations = sourceNode.imageEditState?.annotations ?? [];
  if (!annotations.length) {
    throw new Error('Please add at least one annotation before generating a revised image.');
  }
  const provider = activeImageProvider(imageProviders, activeImageProviderId);
  if (!provider || !provider.apiKey.trim() || !provider.baseUrl.trim()) {
    throw new Error('Please configure an image provider before generating from annotations.');
  }
  const assetId = sourceAssetId ?? sourceNode.assetId;
  if (!assetId) {
    throw new Error('Could not find the selected source image asset.');
  }
  const sourceAsset = await getImageAsset(assetId);
  if (!sourceAsset?.dataUrl) {
    throw new Error('Could not find the selected source image asset.');
  }

  const configuredTargetDimensions = sourceNode.generationConfig?.targetDimensions;
  const targetDimensions = configuredTargetDimensions?.width && configuredTargetDimensions.height
    ? configuredTargetDimensions
    : undefined;
  const aspectRatio = targetDimensions
    ? 'auto'
    : sourceNode.generationConfig?.aspectRatio && sourceNode.generationConfig.aspectRatio !== 'auto'
      ? sourceNode.generationConfig.aspectRatio
      : sourceAsset.width && sourceAsset.height
        ? fixedAspectRatioFromDimensions({ width: sourceAsset.width, height: sourceAsset.height })
        : 'auto';
  const imageSize = sourceNode.generationConfig?.imageSize ?? '2K';
  const placeholderPlacement = placementForAnnotatedPlaceholder(sourceNode, nodes);
  const placeholderNode = addNode('image', placeholderPlacement.position, {
    title: `${sourceNode.title || '图片'} 修改图生成中`,
    prompt: `根据 ${sourceNode.title || sourceNode.id} 的红色标注生成修改图。`,
    size: placeholderPlacement.size,
    status: 'running',
    displayAspectRatio: aspectRatio,
    generationConfig: {
      mode: 'image',
      providerId: provider.id,
      model: provider.model,
      aspectRatio,
      imageSize,
      targetDimensions,
      count: 1,
      strength: sourceNode.generationConfig?.strength ?? 0.65,
      referenceAssetOrder: [sourceAsset.id],
    },
  });
  selectNodes([placeholderNode.id]);

  try {
    const annotatedReferenceRender = await renderAnnotatedImageReference(sourceAsset, annotations);
    const annotatedReference = await ensureImageAssetPreview({
      id: createAssetId('annotated-reference'),
      name: withImageFileExtension(`${sourceNode.title || 'annotated-reference'}-annotations`, annotatedReferenceRender.mimeType),
      mimeType: annotatedReferenceRender.mimeType,
      dataUrl: annotatedReferenceRender.dataUrl,
      createdAt: new Date().toISOString(),
      width: annotatedReferenceRender.width,
      height: annotatedReferenceRender.height,
    });

    const prompt = revisionPrompt(annotatedReferenceRender.prompt);
    const result = await generateImagesByCount(provider, {
      prompt,
      model: provider.model,
      aspectRatio,
      imageSize,
      targetDimensions,
      count: 1,
      referenceImages: [
        {
          name: sourceAsset.name,
          mimeType: sourceAsset.mimeType,
          dataUrl: sourceAsset.dataUrl,
        },
        {
          name: annotatedReference.name,
          mimeType: annotatedReference.mimeType,
          dataUrl: annotatedReference.dataUrl,
        },
      ],
      signal,
    });
    if (!result.ok) {
      throw new Error(result.error ?? 'Image generation from annotations failed.');
    }
    const generated = firstGeneratedImage(result);
    if (!generated?.dataUrl) {
      throw new Error('The image provider did not return a revised image.');
    }

    const resultAsset = await ensureImageAssetPreview({
      id: createAssetId('annotation-edit'),
      name: withImageFileExtension(`${sourceNode.title || 'annotation-edit'}-revised`, generated.mimeType || 'image/png'),
      mimeType: generated.mimeType || 'image/png',
      dataUrl: generated.dataUrl,
      createdAt: new Date().toISOString(),
      width: generated.width,
      height: generated.height,
    });
    await saveImageAsset(resultAsset);
    const placement = placementForAnnotatedResult(sourceNode, resultAsset, nodes);
    const resultNode: CanvasNodeData = {
      ...placeholderNode,
      title: `${sourceNode.title || 'Annotated image'} revised`,
      prompt: `Generated from annotations on ${sourceNode.title || sourceNode.id}.`,
      assetId: resultAsset.id,
      position: placement.position,
      size: placement.size,
      status: 'success',
      error: undefined,
      updatedAt: resultAsset.createdAt,
    };
    updateNode(placeholderNode.id, {
      title: resultNode.title,
      prompt: resultNode.prompt,
      assetId: resultAsset.id,
      position: placement.position,
      size: placement.size,
      status: 'success',
      error: undefined,
      generationConfig: {
        mode: 'image',
        providerId: provider.id,
        model: provider.model,
        aspectRatio,
        imageSize,
        targetDimensions,
        count: 1,
        strength: sourceNode.generationConfig?.strength ?? 0.65,
        referenceAssetOrder: [sourceAsset.id, annotatedReference.id],
      },
    }, { undo: false });

    const previousEditState = sourceNode.imageEditState;
    const revision: CanvasImageEditRevision = {
      id: `image-edit-revision-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      beforeAssetId: sourceAsset.id,
      afterAssetId: resultAsset.id,
      prompt,
      editMode: 'whole',
      providerLabel: provider.label,
      model: result.model ?? provider.model,
      createdAt: resultAsset.createdAt,
    };
    updateNode(sourceNode.id, {
      imageEditState: {
        layers: previousEditState?.layers ?? [],
        activeLayerId: previousEditState?.activeLayerId,
        resultAssetIds: Array.from(new Set([...(previousEditState?.resultAssetIds ?? []), resultAsset.id])),
        annotations,
        draftMask: previousEditState?.draftMask,
        maskSnapshots: previousEditState?.maskSnapshots,
        activeMaskSnapshotId: previousEditState?.activeMaskSnapshotId,
        revisions: [revision, ...(previousEditState?.revisions ?? [])],
        activeRevisionId: revision.id,
      },
    }, { undo: false });
    selectNodes([placeholderNode.id]);

    return {
      sourceAsset,
      annotatedReference,
      resultAsset,
      resultNode,
    };
  } catch (error) {
    updateNode(placeholderNode.id, {
      status: 'error',
      error: errorMessage(error),
    }, { undo: false });
    throw error;
  }
}
