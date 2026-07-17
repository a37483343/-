import { generateImagesByCount } from '../../../services/imageGeneration';
import type {
  CanvasMultiAngleState,
  CanvasNodeData,
  CanvasNodeType,
  CanvasPoint,
  ImageProviderConfig,
} from '../../../types';
import {
  createAssetId,
  ensureImageAssetPreview,
  getImageAsset,
  saveImageAsset,
} from '../../../utils/assetRepository';
import { withImageFileExtension } from '../../../utils/imageAssetNaming';
import {
  GENERATED_IMAGE_NODE_SIZE_CONSTRAINTS,
  imagePreviewNodeSizeForAspectRatioString,
  imagePreviewNodeSizeForAsset,
} from '../../imageNodeSizing';
import { providerReady } from '../image-refine';
import { buildMultiAngleJobs } from './multiAngleConfig';
import { multiAngleOutputPositions } from './multiAnglePlacement';
import { buildMultiAnglePrompt } from './multiAnglePrompt';

type AddNode = (
  type: CanvasNodeType,
  position: CanvasPoint,
  patch?: Partial<CanvasNodeData>,
) => CanvasNodeData;

interface RunMultiAngleGenerationOptions {
  sourceNode: CanvasNodeData;
  sourceAssetId: string;
  settings: CanvasMultiAngleState;
  imageProviders: ImageProviderConfig[];
  activeImageProviderId?: string;
  addNode: AddNode;
  updateNode: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
  selectNodes: (ids: string[]) => void;
  signal?: AbortSignal;
  onProgress?: (completed: number, total: number) => void;
}

export interface MultiAngleGenerationResult {
  total: number;
  successCount: number;
  failedCount: number;
  nodeIds: string[];
  errors: string[];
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

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '多角度图片生成失败。';
}

export async function runMultiAngleGeneration({
  sourceNode,
  sourceAssetId,
  settings,
  imageProviders,
  activeImageProviderId,
  addNode,
  updateNode,
  selectNodes,
  signal,
  onProgress,
}: RunMultiAngleGenerationOptions): Promise<MultiAngleGenerationResult> {
  const provider = imageProviders.find((candidate) => candidate.id === settings.providerId) ??
    imageProviders.find((candidate) => candidate.id === activeImageProviderId) ??
    imageProviders[0];
  if (!providerReady(provider)) {
    throw new Error('请先配置可用的图片 Provider、API Key 和模型。');
  }
  const sourceAsset = await getImageAsset(sourceAssetId);
  if (!sourceAsset?.dataUrl) {
    throw new Error('没有找到当前图片的本地资产。');
  }
  const resolvedSourceAsset = sourceAsset;

  const jobs = buildMultiAngleJobs(settings);
  const model = settings.model?.trim() || provider.model;
  const size = settings.aspectRatio === 'auto'
    ? imagePreviewNodeSizeForAsset(resolvedSourceAsset, GENERATED_IMAGE_NODE_SIZE_CONSTRAINTS)
    : imagePreviewNodeSizeForAspectRatioString(settings.aspectRatio, GENERATED_IMAGE_NODE_SIZE_CONSTRAINTS);
  const positions = multiAngleOutputPositions(sourceNode, size, jobs.length);
  const placeholders = jobs.map((job, index) => {
    const prompt = buildMultiAnglePrompt(settings, job.camera);
    return addNode('image', positions[index], {
      title: `${sourceNode.title || '图片'} · ${job.label}`,
      prompt,
      size,
      status: 'running',
      displayAspectRatio: settings.aspectRatio,
      referencedAssetIds: [resolvedSourceAsset.id],
      multiAngleState: {
        ...settings,
        mode: 'single',
        presetId: 'custom',
        yaw: job.camera.yaw,
        pitch: job.camera.pitch,
        variantCount: 1,
      },
      generationConfig: {
        mode: 'image',
        providerId: provider.id,
        model,
        aspectRatio: settings.aspectRatio,
        imageSize: settings.imageSize,
        count: 1,
        strength: sourceNode.generationConfig?.strength ?? 0.75,
        referenceAssetOrder: [resolvedSourceAsset.id],
      },
    });
  });
  selectNodes(placeholders.map((node) => node.id));

  let nextIndex = 0;
  let completedCount = 0;
  let successCount = 0;
  const errors: string[] = [];
  const concurrency = Math.min(2, jobs.length);

  async function runNext() {
    while (nextIndex < jobs.length) {
      const index = nextIndex;
      nextIndex += 1;
      const job = jobs[index];
      const placeholder = placeholders[index];
      try {
        const prompt = buildMultiAnglePrompt(settings, job.camera);
        const result = await generateImagesByCount(provider, {
          prompt,
          model,
          aspectRatio: settings.aspectRatio,
          imageSize: settings.imageSize,
          count: 1,
          referenceImages: [{
            name: resolvedSourceAsset.name,
            mimeType: resolvedSourceAsset.mimeType,
            dataUrl: resolvedSourceAsset.dataUrl,
          }],
          signal,
        });
        if (!result.ok) {
          throw new Error(result.error ?? `${job.label}生成失败。`);
        }
        const generated = firstGeneratedImage(result);
        if (!generated?.dataUrl) {
          throw new Error('图片 Provider 没有返回图片。');
        }
        const createdAt = new Date().toISOString();
        const asset = await ensureImageAssetPreview({
          id: createAssetId('multi-angle'),
          name: withImageFileExtension(`${sourceNode.title || 'image'}-${job.label}`, generated.mimeType || 'image/png'),
          mimeType: generated.mimeType || 'image/png',
          dataUrl: generated.dataUrl,
          createdAt,
          width: generated.width,
          height: generated.height,
        });
        await saveImageAsset(asset);
        const resultSize = imagePreviewNodeSizeForAsset(asset, GENERATED_IMAGE_NODE_SIZE_CONSTRAINTS);
        updateNode(placeholder.id, {
          assetId: asset.id,
          outputAssetIds: [asset.id],
          size: resultSize,
          status: 'success',
          error: undefined,
        }, { undo: false });
        successCount += 1;
      } catch (error) {
        const message = signal?.aborted ? '生成已取消。' : errorMessage(error);
        errors.push(`${job.label}：${message}`);
        updateNode(placeholder.id, {
          status: 'error',
          error: message,
        }, { undo: false });
      } finally {
        completedCount += 1;
        onProgress?.(completedCount, jobs.length);
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => runNext()));
  selectNodes(placeholders.map((node) => node.id));
  return {
    total: jobs.length,
    successCount,
    failedCount: jobs.length - successCount,
    nodeIds: placeholders.map((node) => node.id),
    errors,
  };
}
