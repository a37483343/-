import { CANVAS_MANUAL_STOP_ERROR } from './runController';

export class CanvasRunAbortError extends Error {
  constructor(message = CANVAS_MANUAL_STOP_ERROR) {
    super(message);
    this.name = 'CanvasRunAbortError';
  }
}

export interface CanvasRunCancellation {
  runId: string;
  targetNodeId: string;
  startedAt: string;
  signal: AbortSignal;
  isCancelled: () => boolean;
  throwIfCancelled: () => void;
}

interface CanvasRunCancellationRecord {
  runId: string;
  targetNodeId: string;
  startedAt: string;
  controller: AbortController;
  nodeIds: Set<string>;
}

const cancellationsByRunId = new Map<string, CanvasRunCancellationRecord>();
const cancellationsByNodeId = new Map<string, CanvasRunCancellationRecord>();
let nextRunIndex = 0;

function createRunId(nodeId: string) {
  nextRunIndex += 1;
  return `canvas-run-${nodeId}-${Date.now()}-${nextRunIndex}`;
}

function signalReason(signal: AbortSignal | undefined) {
  return signal && 'reason' in signal ? (signal as AbortSignal & { reason?: unknown }).reason : undefined;
}

function abortReason(reason: unknown) {
  if (reason instanceof CanvasRunAbortError) {
    return reason;
  }
  if (reason instanceof Error) {
    return new CanvasRunAbortError(reason.message || CANVAS_MANUAL_STOP_ERROR);
  }
  if (typeof reason === 'string' && reason.trim()) {
    return new CanvasRunAbortError(reason.trim());
  }
  return new CanvasRunAbortError();
}

function toCancellation(record: CanvasRunCancellation): CanvasRunCancellation;
function toCancellation(record: CanvasRunCancellationRecord): CanvasRunCancellation;
function toCancellation(record: CanvasRunCancellation | CanvasRunCancellationRecord): CanvasRunCancellation {
  if ('isCancelled' in record) {
    return record;
  }

  return {
    runId: record.runId,
    targetNodeId: record.targetNodeId,
    startedAt: record.startedAt,
    signal: record.controller.signal,
    isCancelled: () => record.controller.signal.aborted,
    throwIfCancelled: () => {
      if (record.controller.signal.aborted) {
        throw abortReason(signalReason(record.controller.signal));
      }
    },
  };
}

export function canvasRunAbortMessage(error?: unknown) {
  if (error instanceof CanvasRunAbortError) {
    return error.message || CANVAS_MANUAL_STOP_ERROR;
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message.trim();
  }
  if (typeof error === 'string' && error.trim()) {
    return error.trim();
  }
  return CANVAS_MANUAL_STOP_ERROR;
}

export function isCanvasRunAbortError(error: unknown) {
  if (error instanceof CanvasRunAbortError) {
    return true;
  }
  if (typeof error === 'string') {
    const message = error.trim();
    return message === CANVAS_MANUAL_STOP_ERROR || message === '请求已取消。';
  }
  if (typeof DOMException !== 'undefined' && error instanceof DOMException && error.name === 'AbortError') {
    return true;
  }
  if (error instanceof Error) {
    return error.name === 'AbortError' || error.message.trim() === CANVAS_MANUAL_STOP_ERROR || error.message.trim() === '请求已取消。';
  }
  return false;
}

export function startCanvasRunCancellation(targetNodeId: string): CanvasRunCancellation {
  const previous = cancellationsByNodeId.get(targetNodeId);
  if (previous && !previous.controller.signal.aborted) {
    previous.controller.abort(new CanvasRunAbortError('新的画布运行已开始，上一轮运行已取消。'));
  }

  const record: CanvasRunCancellationRecord = {
    runId: createRunId(targetNodeId),
    targetNodeId,
    startedAt: new Date().toISOString(),
    controller: new AbortController(),
    nodeIds: new Set([targetNodeId]),
  };

  cancellationsByRunId.set(record.runId, record);
  cancellationsByNodeId.set(targetNodeId, record);
  return toCancellation(record);
}

export function attachCanvasRunCancellationNode(cancellation: CanvasRunCancellation, nodeId: string) {
  const record = cancellationsByRunId.get(cancellation.runId);
  if (!record) {
    return;
  }
  record.nodeIds.add(nodeId);
  cancellationsByNodeId.set(nodeId, record);
}

export function abortCanvasNodeRun(nodeId: string, reason: unknown = CANVAS_MANUAL_STOP_ERROR) {
  const record = cancellationsByNodeId.get(nodeId);
  if (!record) {
    return false;
  }
  if (!record.controller.signal.aborted) {
    record.controller.abort(abortReason(reason));
  }
  return true;
}

export function abortCanvasNodeRuns(nodeIds: readonly string[], reason: unknown = CANVAS_MANUAL_STOP_ERROR) {
  const runIds = new Set<string>();
  let abortedCount = 0;

  nodeIds.forEach((nodeId) => {
    const record = cancellationsByNodeId.get(nodeId);
    if (!record || runIds.has(record.runId)) {
      return;
    }
    runIds.add(record.runId);
    if (abortCanvasNodeRun(nodeId, reason)) {
      abortedCount += 1;
    }
  });

  return abortedCount;
}

export function getCanvasNodeAbortSignal(nodeId: string) {
  return cancellationsByNodeId.get(nodeId)?.controller.signal;
}

export function isCanvasRunCancelled(cancellationOrSignal: CanvasRunCancellation | AbortSignal | undefined) {
  if (!cancellationOrSignal) {
    return false;
  }
  return 'signal' in cancellationOrSignal
    ? cancellationOrSignal.signal.aborted
    : cancellationOrSignal.aborted;
}

export function throwIfCanvasRunCancelled(cancellationOrSignal: CanvasRunCancellation | AbortSignal | undefined) {
  const signal = cancellationOrSignal && 'signal' in cancellationOrSignal
    ? cancellationOrSignal.signal
    : cancellationOrSignal;
  if (!signal?.aborted) {
    return;
  }
  throw abortReason(signalReason(signal));
}

export function finishCanvasRunCancellation(cancellation: CanvasRunCancellation) {
  const record = cancellationsByRunId.get(cancellation.runId);
  if (!record) {
    return;
  }
  record.nodeIds.forEach((nodeId) => {
    if (cancellationsByNodeId.get(nodeId)?.runId === record.runId) {
      cancellationsByNodeId.delete(nodeId);
    }
  });
  cancellationsByRunId.delete(record.runId);
}
