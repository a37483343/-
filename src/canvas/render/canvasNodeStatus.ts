import { isNodeError, isNodeRunning } from '../features/execution/nodeRunState';
import type { CanvasNodeData } from '../../types';

export function canvasStatusClass(status: CanvasNodeData['status']) {
  if (isNodeRunning(status)) {
    return 'running';
  }
  if (isNodeError(status)) {
    return 'error';
  }
  return status;
}

export function canvasStatusTokenLabel(status: CanvasNodeData['status']) {
  if (isNodeRunning(status)) {
    return 'running';
  }
  if (isNodeError(status)) {
    return 'error';
  }
  return status;
}
