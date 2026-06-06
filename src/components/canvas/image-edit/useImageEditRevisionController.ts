import { type Dispatch, type SetStateAction } from 'react';
import {
  activateImageRefineRevision,
  pushImageEditHistory,
  rollbackImageRefineRevision,
  uniqueImageRefineStrings as uniqueStrings,
  useImageRefineRevisionResult,
  type ImageEditHistoryState,
} from '../../../canvas/features/image-refine';
import type { GenerateImageInput } from '../../../services/llm';
import type { ToastMessage } from '../../../store/toastStore';
import type {
  CanvasImageEditLayer,
  CanvasImageEditRevision,
  CanvasImageEditState,
  CanvasNodeData,
} from '../../../types';
import type { ImageAssetRecord } from '../../../utils/assetRepository';

type PushToast = (toast: Omit<ToastMessage, 'id'>) => void;
type ResolveImageEditAsset = (assetId: string) => Promise<ImageAssetRecord | undefined>;

export interface ImageEditRevisionCompareState {
  beforeAssetId: string;
  afterAssetId: string;
}

interface ImageEditRevisionControllerInput {
  revisions: CanvasImageEditRevision[];
  editState: CanvasImageEditState;
  node: CanvasNodeData;
  resolveImageEditAsset: ResolveImageEditAsset;
  commitEditState: (nextState: CanvasImageEditState, options?: { recordHistory?: boolean }) => void;
  setEditHistory: Dispatch<SetStateAction<ImageEditHistoryState>>;
  setEditState: Dispatch<SetStateAction<CanvasImageEditState>>;
  setRevisionCompare: Dispatch<SetStateAction<ImageEditRevisionCompareState | undefined>>;
  setCompareEnabled: Dispatch<SetStateAction<boolean>>;
  setCompareValue: Dispatch<SetStateAction<number>>;
  setEditMode: Dispatch<SetStateAction<NonNullable<GenerateImageInput['editMode']>>>;
  onPatchNode: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
  pushToast: PushToast;
  createLayer: (assetId: string, name: string, locked?: boolean) => CanvasImageEditLayer;
  formatDate: (value?: string) => string;
}

export function useImageEditRevisionController({
  revisions,
  editState,
  node,
  resolveImageEditAsset,
  commitEditState,
  setEditHistory,
  setEditState,
  setRevisionCompare,
  setCompareEnabled,
  setCompareValue,
  setEditMode,
  onPatchNode,
  pushToast,
  createLayer,
  formatDate,
}: ImageEditRevisionControllerInput) {
  async function loadRevisionAssets(revision: CanvasImageEditRevision) {
    const [beforeAsset, afterAsset] = await Promise.all([
      resolveImageEditAsset(revision.beforeAssetId),
      resolveImageEditAsset(revision.afterAssetId),
    ]);
    if (!beforeAsset || !afterAsset) {
      pushToast({
        tone: 'error',
        title: '版本图片资产缺失',
        detail: '无法继续对比、回滚或使用该版本。建议检查本地缓存是否被清理。',
      });
      return undefined;
    }
    return { beforeAsset, afterAsset };
  }

  async function compareRevision(revisionId: string) {
    const revision = revisions.find((candidate) => candidate.id === revisionId);
    if (!revision) {
      return;
    }
    const assets = await loadRevisionAssets(revision);
    if (!assets) {
      return;
    }
    setEditMode('whole');
    setRevisionCompare({
      beforeAssetId: assets.beforeAsset.id,
      afterAssetId: assets.afterAsset.id,
    });
    setCompareEnabled(true);
    setCompareValue(50);
    commitEditState(activateImageRefineRevision(editState, revision.id), { recordHistory: false });
  }

  async function rollbackRevision(revisionId: string) {
    const revision = revisions.find((candidate) => candidate.id === revisionId);
    if (!revision) {
      return;
    }
    const assets = await loadRevisionAssets(revision);
    if (!assets) {
      return;
    }

    const rollbackLayer = createLayer(
      assets.beforeAsset.id,
      `回滚 ${formatDate(revision.createdAt)}`,
    );
    commitEditState(rollbackImageRefineRevision(editState, {
      revisionId: revision.id,
      afterAssetId: assets.afterAsset.id,
      rollbackLayer,
    }));
    setCompareEnabled(false);
    setRevisionCompare(undefined);
    pushToast({
      tone: 'success',
      title: '已回滚到修改前状态',
      detail: '结果图层已隐藏，可在图层面板重新显示。',
    });
  }

  async function useRevisionResult(revisionId: string) {
    const revision = revisions.find((candidate) => candidate.id === revisionId);
    if (!revision) {
      return;
    }
    const assets = await loadRevisionAssets(revision);
    if (!assets) {
      return;
    }

    const nextState = useImageRefineRevisionResult(editState, {
      revisionId: revision.id,
      afterAssetId: assets.afterAsset.id,
      createResultLayer: () => createLayer(
        assets.afterAsset.id,
        `版本结果 ${formatDate(revision.createdAt)}`,
      ),
    });
    setEditHistory((history) => pushImageEditHistory(history, editState));
    setEditState(nextState);
    setRevisionCompare(undefined);
    onPatchNode(node.id, {
      assetId: assets.afterAsset.id,
      outputAssetIds: uniqueStrings([...(node.outputAssetIds ?? []), assets.afterAsset.id]),
      imageEditState: nextState,
    }, { undo: true });
    pushToast({ tone: 'success', title: '已使用该版本结果' });
  }

  return {
    compareRevision,
    rollbackRevision,
    useRevisionResult,
  };
}
