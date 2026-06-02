import type { CanvasImageEditState } from '../../types';

const IMAGE_EDIT_HISTORY_LIMIT = 30;

export interface ImageEditHistoryState {
  past: CanvasImageEditState[];
  future: CanvasImageEditState[];
}

export function createImageEditHistory(): ImageEditHistoryState {
  return {
    past: [],
    future: [],
  };
}

export function cloneImageEditState(state: CanvasImageEditState): CanvasImageEditState {
  return {
    layers: state.layers.map((layer) => ({
      ...layer,
      transform: layer.transform ? { ...layer.transform } : undefined,
    })),
    activeLayerId: state.activeLayerId,
    resultAssetIds: state.resultAssetIds ? [...state.resultAssetIds] : undefined,
    draftMask: state.draftMask ? { ...state.draftMask } : undefined,
    maskSnapshots: state.maskSnapshots ? state.maskSnapshots.map((snapshot) => ({ ...snapshot })) : undefined,
    activeMaskSnapshotId: state.activeMaskSnapshotId,
    revisions: state.revisions ? state.revisions.map((revision) => ({ ...revision })) : undefined,
    activeRevisionId: state.activeRevisionId,
  };
}

function statesEqual(left: CanvasImageEditState, right: CanvasImageEditState) {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function pushImageEditHistory(
  history: ImageEditHistoryState,
  snapshot: CanvasImageEditState,
): ImageEditHistoryState {
  const nextSnapshot = cloneImageEditState(snapshot);
  const previousSnapshot = history.past.at(-1);
  if (previousSnapshot && statesEqual(previousSnapshot, nextSnapshot)) {
    return history;
  }

  return {
    past: [...history.past, nextSnapshot].slice(-IMAGE_EDIT_HISTORY_LIMIT),
    future: [],
  };
}

export function undoImageEditHistory(
  history: ImageEditHistoryState,
  current: CanvasImageEditState,
): { history: ImageEditHistoryState; state?: CanvasImageEditState } {
  const previous = history.past.at(-1);
  if (!previous) {
    return { history };
  }

  return {
    state: cloneImageEditState(previous),
    history: {
      past: history.past.slice(0, -1),
      future: [cloneImageEditState(current), ...history.future].slice(0, IMAGE_EDIT_HISTORY_LIMIT),
    },
  };
}

export function redoImageEditHistory(
  history: ImageEditHistoryState,
  current: CanvasImageEditState,
): { history: ImageEditHistoryState; state?: CanvasImageEditState } {
  const next = history.future[0];
  if (!next) {
    return { history };
  }

  return {
    state: cloneImageEditState(next),
    history: {
      past: [...history.past, cloneImageEditState(current)].slice(-IMAGE_EDIT_HISTORY_LIMIT),
      future: history.future.slice(1),
    },
  };
}
