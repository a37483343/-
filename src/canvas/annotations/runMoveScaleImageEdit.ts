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
import { renderMoveScaleImageReference } from './renderMoveScaleImage';
import { placementForAnnotatedPlaceholder, placementForAnnotatedResult } from './resultPlacement';

interface RunMoveScaleImageEditOptions {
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

export interface RunMoveScaleImageEditResult {
  sourceAsset: ImageAssetRecord;
  guideAsset: ImageAssetRecord;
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

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '未知错误';
}

export async function runMoveScaleImageEdit({
  sourceNode,
  sourceAssetId,
  nodes,
  imageProviders,
  activeImageProviderId,
  addNode,
  updateNode,
  selectNodes,
  signal,
}: RunMoveScaleImageEditOptions): Promise<RunMoveScaleImageEditResult> {
  const edit = sourceNode.imageEditState?.moveScale;
  if (!edit?.sourceRect || !edit.targetRect) {
    throw new Error('请先框选主体并移动到目标位置。');
  }
  const provider = activeImageProvider(imageProviders, activeImageProviderId);
  if (!provider || !provider.apiKey.trim() || !provider.baseUrl.trim()) {
    throw new Error('请先配置图片 Provider，再生成移动缩放修改图。');
  }
  const assetId = sourceAssetId ?? sourceNode.assetId;
  if (!assetId) {
    throw new Error('没有找到当前选中图片的本地资产。');
  }
  const sourceAsset = await getImageAsset(assetId);
  if (!sourceAsset?.dataUrl) {
    throw new Error('没有找到当前选中图片的本地资产。');
  }

  const targetDimensions = sourceAsset.width && sourceAsset.height
    ? { width: sourceAsset.width, height: sourceAsset.height }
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
    title: `${sourceNode.title || '图片'} 移动缩放生成中`,
    prompt: `根据 ${sourceNode.title || sourceNode.id} 的移动缩放框生成修改图。`,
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
    const guideRender = await renderMoveScaleImageReference(sourceAsset, edit);
    const guideAsset = await ensureImageAssetPreview({
      id: createAssetId('move-scale-guide'),
      name: withImageFileExtension(`${sourceNode.title || 'move-scale'}-guide`, guideRender.mimeType),
      mimeType: guideRender.mimeType,
      dataUrl: guideRender.dataUrl,
      createdAt: new Date().toISOString(),
      width: guideRender.width,
      height: guideRender.height,
    });

    const result = await generateImagesByCount(provider, {
      prompt: guideRender.prompt,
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
          name: guideAsset.name,
          mimeType: guideAsset.mimeType,
          dataUrl: guideAsset.dataUrl,
        },
      ],
      signal,
    });
    if (!result.ok) {
      throw new Error(result.error ?? '移动缩放改图生成失败。');
    }
    const generated = firstGeneratedImage(result);
    if (!generated?.dataUrl) {
      throw new Error('图片 Provider 没有返回移动缩放修改图。');
    }

    const resultAsset = await ensureImageAssetPreview({
      id: createAssetId('move-scale-edit'),
      name: withImageFileExtension(`${sourceNode.title || 'move-scale'}-revised`, generated.mimeType || 'image/png'),
      mimeType: generated.mimeType || 'image/png',
      dataUrl: generated.dataUrl,
      createdAt: new Date().toISOString(),
      width: generated.width,
      height: generated.height,
    });
    await saveImageAsset(guideAsset);
    await saveImageAsset(resultAsset);
    const placement = placementForAnnotatedResult(sourceNode, resultAsset, nodes);
    const resultNode: CanvasNodeData = {
      ...placeholderNode,
      title: `${sourceNode.title || '图片'} 移动缩放修改图`,
      prompt: guideRender.prompt,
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
        referenceAssetOrder: [sourceAsset.id, guideAsset.id],
      },
    }, { undo: false });

    const previousEditState = sourceNode.imageEditState;
    const revision: CanvasImageEditRevision = {
      id: `move-scale-revision-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      beforeAssetId: sourceAsset.id,
      afterAssetId: resultAsset.id,
      prompt: guideRender.prompt,
      editMode: 'region',
      providerLabel: provider.label,
      model: result.model ?? provider.model,
      createdAt: resultAsset.createdAt,
    };
    updateNode(sourceNode.id, {
      imageEditState: {
        layers: previousEditState?.layers ?? [],
        activeLayerId: previousEditState?.activeLayerId,
        resultAssetIds: Array.from(new Set([...(previousEditState?.resultAssetIds ?? []), resultAsset.id])),
        annotations: previousEditState?.annotations,
        moveScale: edit,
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
      guideAsset,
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
