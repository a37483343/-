import { useCallback, useState, type RefObject } from 'react';
import {
  clearImageRefineMaskDraft,
  cloneImageEditState,
  deleteImageRefineMaskSnapshot,
  invertMaskPaintDataUrl,
  restoreImageRefineMaskSnapshot,
  setImageRefineMaskDraft,
  snapshotImageRefineMask,
  updateImageRefineMaskDraftFromPaint,
} from '../../../canvas/features/image-refine';
import { createWorkflowId } from '../../../store/workflowStore';
import type { ToastMessage } from '../../../store/toastStore';
import type { CanvasImageEditMaskSnapshot, CanvasImageEditState } from '../../../types';
import type { ImageMaskTool } from './ImageMaskOverlay';

type PushToast = (toast: Omit<ToastMessage, 'id'>) => void;
type MaskSeed = CanvasImageEditState['draftMask'] | CanvasImageEditMaskSnapshot | undefined;

interface ImageEditMaskControllerInput {
  editState: CanvasImageEditState;
  editStateRef: RefObject<CanvasImageEditState | null>;
  setDraftEditState: (nextState: CanvasImageEditState) => void;
  commitEditState: (nextState: CanvasImageEditState, options?: { recordHistory?: boolean }) => void;
  maskCanvasWidth: number;
  maskCanvasHeight: number;
  maskSnapshotCount: number;
  pushToast: PushToast;
}

export function useImageEditMaskController({
  editState,
  editStateRef,
  setDraftEditState,
  commitEditState,
  maskCanvasWidth,
  maskCanvasHeight,
  maskSnapshotCount,
  pushToast,
}: ImageEditMaskControllerInput) {
  const [maskTool, setMaskTool] = useState<ImageMaskTool>('brush');
  const [brushSize, setBrushSize] = useState(36);
  const [maskPaintDataUrl, setMaskPaintDataUrl] = useState<string>();
  const [maskHasPaint, setMaskHasPaint] = useState(false);
  const [maskResetKey, setMaskResetKey] = useState(0);
  const [maskVisible, setMaskVisible] = useState(true);
  const [maskSeedDataUrl, setMaskSeedDataUrl] = useState<string>();

  const resetMaskState = useCallback((initialMask?: MaskSeed) => {
    setMaskTool('brush');
    setMaskPaintDataUrl(initialMask?.dataUrl);
    setMaskHasPaint(Boolean(initialMask));
    setMaskSeedDataUrl(initialMask?.dataUrl);
    setMaskVisible(true);
    setMaskResetKey((value) => value + 1);
  }, []);

  const handleMaskChange = useCallback((
    dataUrl: string | undefined,
    hasPaint: boolean,
    size: { width: number; height: number },
  ) => {
    setMaskPaintDataUrl(dataUrl);
    setMaskHasPaint(hasPaint);
    const currentState = editStateRef.current;
    if (!currentState) {
      return;
    }
    const draftId = dataUrl && hasPaint
      ? currentState.draftMask?.id ?? createWorkflowId('image-edit-mask-draft')
      : '';
    const nextState = cloneImageEditState(updateImageRefineMaskDraftFromPaint(currentState, {
      dataUrl,
      hasPaint,
      width: size.width,
      height: size.height,
      draftId,
      draftName: '蒙版草稿',
      createdAt: new Date().toISOString(),
    }));
    setDraftEditState(nextState);
  }, [editStateRef, setDraftEditState]);

  function clearMask() {
    setMaskPaintDataUrl(undefined);
    setMaskHasPaint(false);
    setMaskSeedDataUrl(undefined);
    setMaskResetKey((value) => value + 1);
    const currentState = editStateRef.current ?? editState;
    commitEditState(clearImageRefineMaskDraft(currentState), { recordHistory: false });
  }

  function snapshotForCurrentMask(createdAt = new Date().toISOString()): {
    state: CanvasImageEditState;
    snapshotId?: string;
  } {
    return snapshotImageRefineMask(editState, {
      dataUrl: maskPaintDataUrl,
      hasPaint: maskHasPaint,
      width: maskCanvasWidth,
      height: maskCanvasHeight,
      snapshotName: `蒙版 ${maskSnapshotCount + 1}`,
      createdAt,
      createSnapshotId: () => createWorkflowId('image-edit-mask'),
    });
  }

  function saveCurrentMaskSnapshot() {
    if (!maskPaintDataUrl || !maskHasPaint) {
      pushToast({ tone: 'info', title: '当前没有可保存的蒙版' });
      return;
    }
    const { state, snapshotId } = snapshotForCurrentMask();
    commitEditState(state);
    const snapshot = state.maskSnapshots?.find((candidate) => candidate.id === snapshotId);
    pushToast({
      tone: 'success',
      title: snapshot ? '已保存蒙版' : '已选中已有蒙版',
      detail: snapshot?.name,
    });
  }

  function restoreMaskSnapshot(snapshotId: string) {
    const result = restoreImageRefineMaskSnapshot(editState, snapshotId, {
      createDraftId: () => createWorkflowId('image-edit-mask-draft'),
      draftName: '蒙版草稿',
      createdAt: new Date().toISOString(),
    });
    if (!result.snapshot || !result.state) {
      return;
    }
    setMaskPaintDataUrl(result.snapshot.dataUrl);
    setMaskHasPaint(true);
    setMaskSeedDataUrl(result.snapshot.dataUrl);
    setMaskVisible(true);
    setMaskResetKey((value) => value + 1);
    commitEditState(result.state, { recordHistory: false });
  }

  function deleteMaskSnapshot(snapshotId: string) {
    commitEditState(deleteImageRefineMaskSnapshot(editState, snapshotId));
    pushToast({ tone: 'success', title: '已删除蒙版快照' });
  }

  async function invertCurrentMask() {
    if (!maskPaintDataUrl || !maskHasPaint) {
      return;
    }
    try {
      const inverted = await invertMaskPaintDataUrl({
        paintDataUrl: maskPaintDataUrl,
        width: maskCanvasWidth,
        height: maskCanvasHeight,
      });
      setMaskPaintDataUrl(inverted);
      setMaskHasPaint(true);
      setMaskSeedDataUrl(inverted);
      setMaskVisible(true);
      setMaskResetKey((value) => value + 1);
      commitEditState(setImageRefineMaskDraft(editState, {
        id: createWorkflowId('image-edit-mask-draft'),
        name: '蒙版草稿',
        dataUrl: inverted,
        width: maskCanvasWidth,
        height: maskCanvasHeight,
        createdAt: new Date().toISOString(),
        activeMaskSnapshotId: undefined,
      }), { recordHistory: false });
      pushToast({ tone: 'success', title: '已反选蒙版' });
    } catch (error) {
      pushToast({
        tone: 'error',
        title: '反选蒙版失败',
        detail: error instanceof Error ? error.message : '无法处理当前蒙版。',
      });
    }
  }

  return {
    maskTool,
    setMaskTool,
    brushSize,
    setBrushSize,
    maskPaintDataUrl,
    maskHasPaint,
    maskResetKey,
    maskVisible,
    setMaskVisible,
    maskSeedDataUrl,
    resetMaskState,
    handleMaskChange,
    clearMask,
    snapshotForCurrentMask,
    saveCurrentMaskSnapshot,
    restoreMaskSnapshot,
    deleteMaskSnapshot,
    invertCurrentMask,
  };
}
