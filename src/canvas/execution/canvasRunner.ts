import { getNodeDefinition } from '../nodeRegistry';
import { rerunMetaInstructionImageBranches } from '../metaInstructionNode';
import { isMetaInstructionNode, metaInstructionNodeLabel } from '../metaInstructionKinds';
import { useApiStore } from '../../store/apiStore';
import { useToastStore } from '../../store/toastStore';
import { useWorkflowStore } from '../../store/workflowStore';
import type { CanvasRunContext, CanvasRunResult } from '../../types';
import { compileCanvasRun } from './graphCompiler';

const MAX_GENERATION_HISTORY = 30;

function failNode(nodeId: string, error: string): CanvasRunResult {
  useWorkflowStore.getState().updateCanvasNode(nodeId, { status: 'error', error }, { undo: false });
  useToastStore.getState().pushToast({ tone: 'error', title: '运行失败', detail: error });
  return { ok: false, error };
}

function createRunContext(): CanvasRunContext {
  const workflow = useWorkflowStore.getState();
  const api = useApiStore.getState();
  const toast = useToastStore.getState();

  return {
    projectId: workflow.currentProjectId,
    nodes: workflow.canvasNodes,
    edges: workflow.canvasEdges,
    textProviders: api.providers,
    imageProviders: workflow.imageProviders,
    updateNode: (id, patch) => workflow.updateCanvasNode(id, patch, {
      undo: false,
      persist: patch.status === 'running' ? false : undefined,
    }),
    addNode: (type, position, patch) => workflow.addCanvasNode(type, position, patch, { undo: false, persist: false }),
    addNodes: (nodes) => workflow.addCanvasNodesBatch(nodes, { undo: false, persist: false }),
    addEdge: (edge) => workflow.addCanvasEdge(edge, { undo: false, persist: false }),
    addEdges: (edges) => workflow.addCanvasEdgesBatch(edges, { undo: false, persist: false }),
    addLog: (log) => workflow.addLog(log, { persist: false }),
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

    const latestNode = useWorkflowStore.getState().canvasNodes.find((item) => item.id === node.id) ?? node;
    const generationHistory = result.outputs?.generationHistory?.length
      ? [
        ...result.outputs.generationHistory,
        ...(latestNode.generationHistory ?? []),
      ].slice(0, MAX_GENERATION_HISTORY)
      : latestNode.generationHistory;

    useWorkflowStore.getState().updateCanvasNode(node.id, {
      status: 'success',
      error: undefined,
      textOutput: result.outputs?.textOutput ?? latestNode.textOutput,
      outputAssetIds: result.outputs?.imageAssetIds ?? latestNode.outputAssetIds,
      generationHistory,
    }, { undo: false });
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

export async function rerunMetaInstructionNodeBranches(
  targetNodeId: string,
  branchIds?: string[],
): Promise<CanvasRunResult> {
  const workflow = useWorkflowStore.getState();
  const node = workflow.canvasNodes.find((item) => item.id === targetNodeId);
  if (!isMetaInstructionNode(node)) {
    return failNode(targetNodeId, '请先选择一个通用元指令节点或电商海报通用节点。');
  }
  const nodeLabel = metaInstructionNodeLabel(node.type);

  const result = await rerunMetaInstructionImageBranches(node, createRunContext(), { branchIds });
  const latestNode = useWorkflowStore.getState().canvasNodes.find((item) => item.id === targetNodeId) ?? node;
  const generationHistory = result.outputs?.generationHistory?.length
    ? [
      ...result.outputs.generationHistory,
      ...(latestNode.generationHistory ?? []),
    ].slice(0, MAX_GENERATION_HISTORY)
    : latestNode.generationHistory;
  const hasFailedBranches = Boolean(latestNode.metaInstructionState?.branches.some((branch) => branch.status === 'error'));

  useWorkflowStore.getState().updateCanvasNode(targetNodeId, {
    status: result.ok && !hasFailedBranches ? 'success' : 'error',
    error: result.ok && !hasFailedBranches ? undefined : result.error ?? '仍有分支图片生成失败。',
    textOutput: result.outputs?.textOutput ?? latestNode.textOutput,
    outputAssetIds: result.outputs?.imageAssetIds ?? latestNode.outputAssetIds,
    generationHistory,
  }, { undo: false });

  useToastStore.getState().pushToast({
    tone: result.ok && !hasFailedBranches ? 'success' : 'error',
    title: result.ok && !hasFailedBranches ? `${nodeLabel}图片分支已重新生成` : '重新生成完成，仍有失败分支',
    detail: result.error,
  });

  return result;
}
