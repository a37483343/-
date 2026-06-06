import { type Dispatch, type SetStateAction } from 'react';
import {
  composeImageEditLayers,
  createImageRefineWorkflowExportPayload,
  downloadDataUrl,
  downloadJson,
  imageRefineWorkflowAssetIds,
  missingImageRefineWorkflowAssetIds,
  resolvedImageRefineWorkflowAssets,
  safeDownloadName,
  uniqueImageRefineStrings as uniqueStrings,
} from '../../../canvas/features/image-refine';
import type { GenerateImageInput, ImageGenerationSize } from '../../../services/llm';
import { cacheCanvasImageAsset } from '../../../stores/canvasAssetStore';
import type { ToastMessage } from '../../../store/toastStore';
import type {
  CanvasGenerationConfig,
  CanvasImageEditLayer,
  CanvasImageEditState,
  CanvasNodeData,
  ImageProviderConfig,
} from '../../../types';
import {
  createAssetId,
  ensureImageAssetPreview,
  saveImageAsset,
  type ImageAssetRecord,
} from '../../../utils/assetRepository';

type PushToast = (toast: Omit<ToastMessage, 'id'>) => void;
type ResolveImageEditAsset = (assetId: string) => Promise<ImageAssetRecord | undefined>;

interface ImageEditExportControllerInput {
  layerAssets: Array<{ layer: CanvasImageEditLayer; asset: ImageAssetRecord }>;
  node: CanvasNodeData;
  editState: CanvasImageEditState;
  prompt: string;
  selectedProvider?: ImageProviderConfig;
  selectedModel?: string;
  aspectRatio: CanvasGenerationConfig['aspectRatio'];
  imageSize: ImageGenerationSize;
  editMode: NonNullable<GenerateImageInput['editMode']>;
  setAssetById: Dispatch<SetStateAction<Map<string, ImageAssetRecord>>>;
  commitEditState: (nextState: CanvasImageEditState, options?: { recordHistory?: boolean }) => void;
  resolveImageEditAsset: ResolveImageEditAsset;
  pushToast: PushToast;
  createLayer: (assetId: string, name: string, locked?: boolean) => CanvasImageEditLayer;
}

export function useImageEditExportController({
  layerAssets,
  node,
  editState,
  prompt,
  selectedProvider,
  selectedModel,
  aspectRatio,
  imageSize,
  editMode,
  setAssetById,
  commitEditState,
  resolveImageEditAsset,
  pushToast,
  createLayer,
}: ImageEditExportControllerInput) {
  async function downloadVisibleComposition() {
    if (!layerAssets.length) {
      return;
    }
    try {
      const composed = await composeImageEditLayers(layerAssets);
      downloadDataUrl(composed.dataUrl, `${node.title || 'image'}-composition.png`);
      pushToast({ tone: 'success', title: '已导出当前合成图' });
    } catch (error) {
      pushToast({
        tone: 'error',
        title: '导出合成图失败',
        detail: error instanceof Error ? error.message : '无法合成当前图层。',
      });
    }
  }

  async function flattenVisibleCompositionToLayer() {
    if (!layerAssets.length) {
      return;
    }
    try {
      const composed = await composeImageEditLayers(layerAssets);
      const createdAt = new Date().toISOString();
      const asset = await ensureImageAssetPreview({
        id: createAssetId('image-edit-flattened'),
        name: `${node.title || '图片'}-合成图层.png`,
        mimeType: composed.mimeType,
        dataUrl: composed.dataUrl,
        width: composed.width,
        height: composed.height,
        createdAt,
      });
      await saveImageAsset(asset);
      cacheCanvasImageAsset(asset);
      setAssetById((current) => new Map(current).set(asset.id, asset));
      const layer = createLayer(asset.id, '合成图层');
      commitEditState({
        ...editState,
        layers: [...editState.layers, layer],
        activeLayerId: layer.id,
        resultAssetIds: uniqueStrings([...(editState.resultAssetIds ?? []), asset.id]),
      });
      pushToast({
        tone: 'success',
        title: '已生成合成图层',
        detail: '当前可见图层已保存为新的结果图层。',
      });
    } catch (error) {
      pushToast({
        tone: 'error',
        title: '生成合成图层失败',
        detail: error instanceof Error ? error.message : '无法保存当前合成结果。',
      });
    }
  }

  async function downloadImageEditWorkflowJson() {
    const referencedAssetIds = imageRefineWorkflowAssetIds(editState);
    const assetsWithIds = await Promise.all(referencedAssetIds.map(async (assetId) => ({
      assetId,
      asset: await resolveImageEditAsset(assetId),
    })));
    const missingAssetIds = missingImageRefineWorkflowAssetIds(assetsWithIds);
    if (missingAssetIds.length) {
      pushToast({
        tone: 'error',
        title: '导出失败：图片资产缺失',
        detail: `缺少 ${missingAssetIds.length} 个图片资产，无法生成完整工作流。`,
      });
      return;
    }
    const assets = resolvedImageRefineWorkflowAssets(assetsWithIds);
    const exportPayload = createImageRefineWorkflowExportPayload({
      node,
      prompt,
      editState,
      assets,
      provider: selectedProvider,
      selectedModel,
      controls: {
        aspectRatio,
        imageSize,
        editMode,
      },
    });

    downloadJson(exportPayload, `${safeDownloadName(node.title || 'image-edit-workflow')}.json`);
    pushToast({
      tone: 'success',
      title: '已导出工作流 JSON',
      detail: '导出文件不包含 Provider API Key。',
    });
  }

  return {
    downloadVisibleComposition,
    flattenVisibleCompositionToLayer,
    downloadImageEditWorkflowJson,
  };
}
