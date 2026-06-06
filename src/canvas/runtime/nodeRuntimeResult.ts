import type { CanvasRunOutputs, CanvasRunResult } from '../../types';

export type CanvasNodeRunOutputs = CanvasRunOutputs;
export type CanvasNodeRunResult = CanvasRunResult;

export type CanvasNodeRuntimeStatus = 'success' | 'error';

export interface CanvasNodeRuntimeErrorShape {
  status: Extract<CanvasNodeRuntimeStatus, 'error'>;
  error: string;
}

export interface CanvasNodeRuntimeSuccessShape {
  status: Extract<CanvasNodeRuntimeStatus, 'success'>;
  error?: undefined;
}

export type CanvasNodeRuntimeStatusShape =
  | CanvasNodeRuntimeErrorShape
  | CanvasNodeRuntimeSuccessShape;

export function createCanvasRunSuccess(
  outputs?: CanvasNodeRunOutputs,
  createdNodeIds?: string[],
): CanvasNodeRunResult {
  return {
    ok: true,
    ...(outputs ? { outputs } : {}),
    ...(createdNodeIds?.length ? { createdNodeIds } : {}),
  };
}

export function createCanvasRunFailure(error: string, outputs?: CanvasNodeRunOutputs): CanvasNodeRunResult {
  return {
    ok: false,
    error,
    ...(outputs ? { outputs } : {}),
  };
}

export function isCanvasRunFailure(result: CanvasNodeRunResult) {
  return !result.ok;
}
