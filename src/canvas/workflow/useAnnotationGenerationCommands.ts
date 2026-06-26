import { useCallback, useState } from 'react';
import { runAnnotatedImageEdit } from '../annotations/runAnnotatedImageEdit';
import { runMoveScaleImageEdit } from '../annotations/runMoveScaleImageEdit';
import type { ToastMessage } from '../../store/toastStore';
import type {
  CanvasImageAnnotation,
  CanvasImageMoveScaleState,
  CanvasNodeData,
  CanvasNodeType,
  CanvasPoint,
  ImageProviderConfig,
} from '../../types';

type PushToast = (toast: Omit<ToastMessage, 'id'>) => void;

interface UseAnnotationGenerationCommandsOptions {
  activeEditableNode?: CanvasNodeData;
  canAnnotateSelectedNode: boolean;
  selectedAnnotations: CanvasImageAnnotation[];
  selectedMoveScale?: CanvasImageMoveScaleState;
  nodes: CanvasNodeData[];
  imageProviders: ImageProviderConfig[];
  activeImageProviderId?: string;
  primaryAssetIdForNode: (node?: CanvasNodeData) => string | undefined;
  addNode: (type: CanvasNodeType, position: CanvasPoint, patch?: Partial<CanvasNodeData>) => CanvasNodeData;
  updateNode: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
  selectNodes: (ids: string[]) => void;
  pushToast: PushToast;
  onAnnotatedEditComplete: () => void;
  onMoveScaleEditComplete: () => void;
}

export function useAnnotationGenerationCommands({
  activeEditableNode,
  canAnnotateSelectedNode,
  selectedAnnotations,
  selectedMoveScale,
  nodes,
  imageProviders,
  activeImageProviderId,
  primaryAssetIdForNode,
  addNode,
  updateNode,
  selectNodes,
  pushToast,
  onAnnotatedEditComplete,
  onMoveScaleEditComplete,
}: UseAnnotationGenerationCommandsOptions) {
  const [running, setRunning] = useState(false);

  const runSelectedAnnotatedEdit = useCallback(async () => {
    if (!activeEditableNode || !canAnnotateSelectedNode) {
      pushToast({ tone: 'error', title: 'Select an image node first.' });
      return;
    }
    const sourceAssetId = primaryAssetIdForNode(activeEditableNode);
    if (!sourceAssetId) {
      pushToast({ tone: 'error', title: 'Could not find the selected source image asset.' });
      return;
    }
    if (!selectedAnnotations.length) {
      pushToast({ tone: 'info', title: 'Add annotations before generating.' });
      return;
    }
    setRunning(true);
    try {
      pushToast({ tone: 'info', title: 'Generating revised image from annotations...' });
      const result = await runAnnotatedImageEdit({
        sourceNode: activeEditableNode,
        sourceAssetId,
        nodes,
        imageProviders,
        activeImageProviderId,
        addNode,
        updateNode,
        selectNodes,
      });
      pushToast({
        tone: 'success',
        title: 'Revised image added beside the original.',
        detail: result.resultAsset.name,
      });
      onAnnotatedEditComplete();
    } catch (error) {
      pushToast({
        tone: 'error',
        title: 'Annotation edit failed',
        detail: error instanceof Error ? error.message : 'Unknown error',
      });
    } finally {
      setRunning(false);
    }
  }, [
    activeImageProviderId,
    activeEditableNode,
    addNode,
    canAnnotateSelectedNode,
    imageProviders,
    nodes,
    onAnnotatedEditComplete,
    primaryAssetIdForNode,
    pushToast,
    selectNodes,
    selectedAnnotations.length,
    updateNode,
  ]);

  const runSelectedMoveScaleEdit = useCallback(async () => {
    if (!activeEditableNode || !canAnnotateSelectedNode) {
      pushToast({ tone: 'error', title: '请先选中一张图片节点。' });
      return;
    }
    const sourceAssetId = primaryAssetIdForNode(activeEditableNode);
    if (!sourceAssetId) {
      pushToast({ tone: 'error', title: 'Could not find the selected source image asset.' });
      return;
    }
    const edit = selectedMoveScale ?? activeEditableNode.imageEditState?.moveScale;
    if (!edit?.sourceRect || !edit.targetRect) {
      pushToast({ tone: 'info', title: '请先框选产品并移动到目标位置。' });
      return;
    }
    setRunning(true);
    try {
      pushToast({ tone: 'info', title: '正在根据移动缩放框生成修改图...' });
      const result = await runMoveScaleImageEdit({
        sourceNode: {
          ...activeEditableNode,
          imageEditState: {
            ...activeEditableNode.imageEditState,
            layers: activeEditableNode.imageEditState?.layers ?? [],
            moveScale: edit,
          },
        },
        sourceAssetId,
        nodes,
        imageProviders,
        activeImageProviderId,
        addNode,
        updateNode,
        selectNodes,
      });
      pushToast({
        tone: 'success',
        title: '移动缩放结果已添加到右侧。',
        detail: result.resultAsset.name,
      });
      onMoveScaleEditComplete();
    } catch (error) {
      pushToast({
        tone: 'error',
        title: '移动缩放生成失败',
        detail: error instanceof Error ? error.message : 'Unknown error',
      });
    } finally {
      setRunning(false);
    }
  }, [
    activeImageProviderId,
    activeEditableNode,
    addNode,
    canAnnotateSelectedNode,
    imageProviders,
    nodes,
    onMoveScaleEditComplete,
    primaryAssetIdForNode,
    pushToast,
    selectNodes,
    selectedMoveScale,
    updateNode,
  ]);

  return {
    running,
    runSelectedAnnotatedEdit,
    runSelectedMoveScaleEdit,
  };
}
