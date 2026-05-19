import { getNodeDefinition } from '../nodeRegistry';
import { useToastStore } from '../../store/toastStore';
import { useWorkflowStore } from '../../store/workflowStore';
import type { CanvasRunContext, CanvasRunResult } from '../../types';
import { compileCanvasRun } from './graphCompiler';

function failNode(nodeId: string, error: string): CanvasRunResult {
  useWorkflowStore.getState().updateCanvasNode(nodeId, { status: 'failed', error });
  useToastStore.getState().pushToast({ tone: 'error', title: '运行失败', detail: error });
  return { ok: false, error };
}

function createRunContext(): CanvasRunContext {
  const workflow = useWorkflowStore.getState();
  const toast = useToastStore.getState();

  return {
    nodes: workflow.canvasNodes,
    edges: workflow.canvasEdges,
    imageProviders: workflow.imageProviders,
    updateNode: workflow.updateCanvasNode,
    addNode: workflow.addCanvasNode,
    addEdge: workflow.addCanvasEdge,
    addLog: workflow.addLog,
    pushToast: toast.pushToast,
  };
}

export async function runCanvasNode(targetNodeId: string): Promise<CanvasRunResult> {
  const workflow = useWorkflowStore.getState();
  const compileResult = compileCanvasRun(targetNodeId, workflow.canvasNodes, workflow.canvasEdges);

  if (!compileResult.ok || !compileResult.plan) {
    return failNode(targetNodeId, compileResult.error ?? '无法编译画布运行计划。');
  }

  let lastResult: CanvasRunResult = { ok: true };

  for (const node of compileResult.plan.nodes) {
    const definition = getNodeDefinition(node.type);
    if (!definition.executable || !definition.executor) {
      continue;
    }

    const result = await definition.executor(node, createRunContext());
    lastResult = result;

    if (!result.ok) {
      return failNode(node.id, result.error ?? '节点运行失败。');
    }

    useWorkflowStore.getState().updateCanvasNode(node.id, {
      status: 'success',
      error: undefined,
      outputAssetIds: result.outputs?.imageAssetIds ?? node.outputAssetIds,
    });
  }

  if (lastResult.ok) {
    useToastStore.getState().pushToast({
      tone: 'success',
      title: '画布节点运行完成',
      detail: lastResult.outputs?.imageAssetIds?.length
        ? `已生成 ${lastResult.outputs.imageAssetIds.length} 张图片。`
        : undefined,
    });
  }

  return lastResult;
}
