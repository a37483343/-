import type { CanvasImagePreviewSourceState } from '../../types';
import type { GeneratorTextInputSource } from '../generatorInputSources';

export function sameStringList(a?: string[], b?: string[]) {
  if (a === b) {
    return true;
  }
  if (!a || !b || a.length !== b.length) {
    return false;
  }
  return a.every((value, index) => value === b[index]);
}

export function sameInputSummary(
  a?: { images: number; texts: number; videos?: number; audios?: number },
  b?: { images: number; texts: number; videos?: number; audios?: number },
) {
  return a === b || Boolean(a && b &&
    a.images === b.images &&
    a.texts === b.texts &&
    a.videos === b.videos &&
    a.audios === b.audios);
}

export function sameImagePreviewSourceState(a?: CanvasImagePreviewSourceState, b?: CanvasImagePreviewSourceState) {
  return a === b || Boolean(a && b &&
    a.sourceNodeId === b.sourceNodeId &&
    a.sourceTitle === b.sourceTitle &&
    a.status === b.status &&
    a.expectedCount === b.expectedCount &&
    a.completedCount === b.completedCount &&
    a.failedCount === b.failedCount &&
    a.runningCount === b.runningCount &&
    a.queuedCount === b.queuedCount &&
    a.isRunning === b.isRunning &&
    a.hasError === b.hasError &&
    a.aspectRatio === b.aspectRatio &&
    a.error === b.error &&
    sameStringList(a.failedMessages, b.failedMessages));
}

export function sameGeneratorTextInputSources(a?: GeneratorTextInputSource[], b?: GeneratorTextInputSource[]) {
  if (a === b) {
    return true;
  }
  if (!a || !b || a.length !== b.length) {
    return false;
  }
  return a.every((source, index) => {
    const next = b[index];
    return source.edgeId === next.edgeId &&
      source.nodeId === next.nodeId &&
      source.title === next.title &&
      source.content === next.content;
  });
}
