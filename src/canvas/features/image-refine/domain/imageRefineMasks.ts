import type { CanvasImageEditMaskSnapshot, CanvasImageEditState } from '../../../../types';

export interface ImageRefineMaskPaintInput {
  dataUrl: string | undefined;
  hasPaint: boolean;
  width: number;
  height: number;
  draftId: string;
  draftName: string;
  createdAt: string;
}

export interface ImageRefineMaskSnapshotInput {
  dataUrl: string | undefined;
  hasPaint: boolean;
  width: number;
  height: number;
  snapshotName: string;
  createdAt: string;
  createSnapshotId: () => string;
  maxSnapshots?: number;
}

export interface ImageRefineMaskDraftInput {
  id: string;
  name: string;
  dataUrl: string;
  width: number;
  height: number;
  createdAt: string;
  activeMaskSnapshotId?: string;
}

export function updateImageRefineMaskDraftFromPaint(
  state: CanvasImageEditState,
  input: ImageRefineMaskPaintInput,
): CanvasImageEditState {
  if (!input.dataUrl || !input.hasPaint) {
    return clearImageRefineMaskDraft(state);
  }
  return setImageRefineMaskDraft(state, {
    id: state.draftMask?.id ?? input.draftId,
    name: input.draftName,
    dataUrl: input.dataUrl,
    width: input.width,
    height: input.height,
    createdAt: input.createdAt,
    activeMaskSnapshotId: state.activeMaskSnapshotId,
  });
}

export function clearImageRefineMaskDraft(state: CanvasImageEditState): CanvasImageEditState {
  return {
    ...state,
    draftMask: undefined,
    activeMaskSnapshotId: undefined,
  };
}

export function setImageRefineMaskDraft(
  state: CanvasImageEditState,
  input: ImageRefineMaskDraftInput,
): CanvasImageEditState {
  return {
    ...state,
    draftMask: {
      id: input.id,
      name: input.name,
      dataUrl: input.dataUrl,
      width: input.width,
      height: input.height,
      createdAt: input.createdAt,
    },
    activeMaskSnapshotId: input.activeMaskSnapshotId,
  };
}

export function snapshotImageRefineMask(
  state: CanvasImageEditState,
  input: ImageRefineMaskSnapshotInput,
): { state: CanvasImageEditState; snapshotId?: string } {
  if (!input.dataUrl || !input.hasPaint) {
    return { state };
  }

  const maskSnapshots = state.maskSnapshots ?? [];
  const existing = maskSnapshots.find((snapshot) => (
    snapshot.dataUrl === input.dataUrl &&
    snapshot.width === input.width &&
    snapshot.height === input.height
  ));
  if (existing) {
    return {
      state: {
        ...state,
        activeMaskSnapshotId: existing.id,
      },
      snapshotId: existing.id,
    };
  }

  const snapshot: CanvasImageEditMaskSnapshot = {
    id: input.createSnapshotId(),
    name: input.snapshotName,
    dataUrl: input.dataUrl,
    width: input.width,
    height: input.height,
    createdAt: input.createdAt,
  };
  return {
    state: {
      ...state,
      maskSnapshots: [...maskSnapshots, snapshot].slice(-(input.maxSnapshots ?? 24)),
      activeMaskSnapshotId: snapshot.id,
    },
    snapshotId: snapshot.id,
  };
}

export function restoreImageRefineMaskSnapshot(
  state: CanvasImageEditState,
  snapshotId: string,
  options: { createDraftId: () => string; draftName: string; createdAt: string },
): { state?: CanvasImageEditState; snapshot?: CanvasImageEditMaskSnapshot } {
  const snapshot = state.maskSnapshots?.find((candidate) => candidate.id === snapshotId);
  if (!snapshot) {
    return {};
  }
  return {
    snapshot,
    state: setImageRefineMaskDraft(state, {
      id: options.createDraftId(),
      name: options.draftName,
      dataUrl: snapshot.dataUrl,
      width: snapshot.width,
      height: snapshot.height,
      createdAt: options.createdAt,
      activeMaskSnapshotId: snapshot.id,
    }),
  };
}

export function deleteImageRefineMaskSnapshot(
  state: CanvasImageEditState,
  snapshotId: string,
): CanvasImageEditState {
  const maskSnapshots = state.maskSnapshots ?? [];
  return {
    ...state,
    maskSnapshots: maskSnapshots.filter((snapshot) => snapshot.id !== snapshotId),
    activeMaskSnapshotId: state.activeMaskSnapshotId === snapshotId ? undefined : state.activeMaskSnapshotId,
  };
}
