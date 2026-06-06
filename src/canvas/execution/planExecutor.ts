import { getNodeDefinition } from '../nodeRegistry';
import {
  attachCanvasRunCancellationNode,
  canvasRunAbortMessage,
  createCanvasRunFailure,
  createCanvasRunSuccess,
  isCanvasRunAbortError,
  isCanvasRunCancelled,
  throwIfCanvasRunCancelled,
  type CanvasExecutionContext,
  type CanvasNodeRunResult,
  type CanvasRunCancellation,
} from '../runtime';
import type { CanvasExecutionPlan } from './graphCompiler';
import { commitCanvasNodeRunSuccess, failCanvasRunNode } from './runLifecycle';

export async function executeCanvasRunPlan(
  plan: CanvasExecutionPlan,
  context: CanvasExecutionContext,
  cancellation: CanvasRunCancellation,
): Promise<CanvasNodeRunResult> {
  let lastResult: CanvasNodeRunResult = createCanvasRunSuccess();

  try {
    for (const node of plan.nodes) {
      throwIfCanvasRunCancelled(cancellation);
      attachCanvasRunCancellationNode(cancellation, node.id);
      const definition = getNodeDefinition(node.type);
      if (!definition.executable || !definition.executor) {
        continue;
      }

      const result = await definition.executor(node, context);
      lastResult = result;

      if (isCanvasRunCancelled(cancellation)) {
        return createCanvasRunFailure(canvasRunAbortMessage(cancellation.signal.reason));
      }

      if (!result.ok) {
        if (isCanvasRunAbortError(result.error)) {
          return createCanvasRunFailure(canvasRunAbortMessage(result.error));
        }
        return failCanvasRunNode(node.id, result.error ?? '节点运行失败。');
      }

      throwIfCanvasRunCancelled(cancellation);
      commitCanvasNodeRunSuccess(node.id, result, node);
    }
  } catch (error) {
    if (isCanvasRunAbortError(error)) {
      return createCanvasRunFailure(canvasRunAbortMessage(error));
    }
    throw error;
  }

  return lastResult;
}
