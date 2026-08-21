import { rerunMetaInstructionImageBranches } from '../metaInstructionNode';
import { isMetaInstructionNode, metaInstructionNodeLabel } from '../metaInstructionKinds';
import { useWorkflowStore } from '../../store/workflowStore';
import {
  canvasRunAbortMessage,
  createCanvasRunFailure,
  finishCanvasRunCancellation,
  isCanvasRunAbortError,
  isCanvasRunCancelled,
  startCanvasRunCancellation,
  type CanvasNodeRunResult,
} from '../runtime';
import { compileCanvasRun } from './graphCompiler';
import { executeCanvasRunPlan } from './planExecutor';
import { createStoreBackedCanvasRunContext } from './runContextFactory';
import {
  commitMetaInstructionBranchRunResult,
  failCanvasRunNode,
  pushCanvasRunCompletionToast,
} from './runLifecycle';
import type { ProviderRuntimeScope } from '../../providers';

export async function runCanvasNode(
  targetNodeId: string,
  providerScope?: ProviderRuntimeScope,
): Promise<CanvasNodeRunResult> {
  const workflow = useWorkflowStore.getState();
  const targetNode = workflow.canvasNodes.find((node) => node.id === targetNodeId);
  const compileResult = compileCanvasRun(targetNodeId, workflow.canvasNodes, workflow.canvasEdges);

  if (!compileResult.ok || !compileResult.plan) {
    return failCanvasRunNode(targetNodeId, compileResult.error ?? '无法编译画布运行计划。');
  }

  const cancellation = startCanvasRunCancellation(targetNodeId);
  const context = createStoreBackedCanvasRunContext(
    cancellation,
    providerScope ?? (targetNode?.workspaceRole === 'image-operations' ? 'operations' : 'canvas'),
  );
  let lastResult: CanvasNodeRunResult;

  try {
    lastResult = await executeCanvasRunPlan(compileResult.plan, context, cancellation);
  } catch (error) {
    if (isCanvasRunAbortError(error)) {
      return createCanvasRunFailure(canvasRunAbortMessage(error));
    }
    throw error;
  } finally {
    finishCanvasRunCancellation(cancellation);
  }

  if (lastResult.ok) {
    pushCanvasRunCompletionToast(lastResult);
  }

  return lastResult;
}

export async function rerunMetaInstructionNodeBranches(
  targetNodeId: string,
  branchIds?: string[],
): Promise<CanvasNodeRunResult> {
  const workflow = useWorkflowStore.getState();
  const node = workflow.canvasNodes.find((item) => item.id === targetNodeId);
  if (!isMetaInstructionNode(node)) {
    return failCanvasRunNode(targetNodeId, '请先选择一个电商海报通用节点。');
  }
  const nodeLabel = metaInstructionNodeLabel(node.type);

  const cancellation = startCanvasRunCancellation(targetNodeId);
  let result: CanvasNodeRunResult;
  try {
    result = await rerunMetaInstructionImageBranches(node, createStoreBackedCanvasRunContext(cancellation), { branchIds });
    if (isCanvasRunCancelled(cancellation)) {
      return createCanvasRunFailure(canvasRunAbortMessage(cancellation.signal.reason));
    }
  } catch (error) {
    if (isCanvasRunAbortError(error)) {
      return createCanvasRunFailure(canvasRunAbortMessage(error));
    }
    throw error;
  } finally {
    finishCanvasRunCancellation(cancellation);
  }
  commitMetaInstructionBranchRunResult(targetNodeId, result, node, nodeLabel);

  return result;
}
