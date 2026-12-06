import type {
  CanvasNodeData,
  CanvasRunContext,
  CanvasRunResult,
} from '../../../types';
import { PORTS } from '../ports';
import { createCanvasRuntimeId } from '../runtimeIds';
import { getNodeDefinition } from '../../nodeRegistry';
import {
  evaluateLoopPrompt,
  sliceLoopImageAssets,
  splitTextIntoPromptItems,
} from './loopHelpers';

export async function runLoopNode(
  node: CanvasNodeData,
  context: CanvasRunContext,
): Promise<CanvasRunResult> {
  const startedAt = new Date().toISOString();
  context.updateNode(node.id, { status: 'running', error: undefined });

  const loopState = node.loopState ?? {
    count: 3,
    mode: 'serial',
    enableImage: true,
    enablePrompt: true,
    loopStart: 1,
    batchSize: 1,
    variablePrompt: '',
  };

  const count = Math.max(1, Math.min(100, Number(loopState.count) || 1));
  const isParallel = loopState.mode === 'parallel';

  // Gather upstream prompts
  const upstreamPromptItems: string[] = [];
  if (loopState.enablePrompt) {
    const textInEdges = context.edges.filter(
      (edge) => edge.toNodeId === node.id && edge.toPortId === PORTS.textIn,
    );
    for (const edge of textInEdges) {
      const upstreamNode = context.nodes.find((n) => n.id === edge.fromNodeId);
      const text = upstreamNode?.textOutput || upstreamNode?.prompt || '';
      if (text.trim()) {
        upstreamPromptItems.push(...splitTextIntoPromptItems(text));
      }
    }
  }

  // Gather upstream image asset IDs
  const upstreamImageAssetIds: string[] = [];
  if (loopState.enableImage) {
    const imageInEdges = context.edges.filter(
      (edge) => edge.toNodeId === node.id && edge.toPortId === PORTS.imageIn,
    );
    for (const edge of imageInEdges) {
      const upstreamNode = context.nodes.find((n) => n.id === edge.fromNodeId);
      if (upstreamNode) {
        const assets = [
          upstreamNode.assetId,
          ...(upstreamNode.outputAssetIds ?? []),
        ].filter(Boolean) as string[];
        upstreamImageAssetIds.push(...assets);
      }
    }
  }

  // Find connected downstream targets
  const downstreamEdges = context.edges.filter((edge) => edge.fromNodeId === node.id);
  const downstreamNodeIds = Array.from(new Set(downstreamEdges.map((e) => e.toNodeId)));
  const downstreamTargets = downstreamNodeIds
    .map((id) => context.nodes.find((n) => n.id === id))
    .filter((n): n is CanvasNodeData => Boolean(n));

  const executableTargets = downstreamTargets.filter((target) => {
    const def = getNodeDefinition(target.type);
    return Boolean(def.executable && def.executor);
  });

  const allOutputs: string[] = [];
  const createdNodeIds: string[] = [];

  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: node.id,
    providerName: 'Loop Engine',
    model: `mode:${loopState.mode}`,
    status: 'started',
    message: `启动循环任务：共 ${count} 轮 (${isParallel ? '并发' : '串行'})`,
    startedAt,
  });

  try {
    const runRound = async (round: number) => {
      context.throwIfCancelled?.();
      const currentPrompt = evaluateLoopPrompt(loopState, round, upstreamPromptItems);
      const currentImages = sliceLoopImageAssets(
        upstreamImageAssetIds,
        loopState.loopStart,
        loopState.batchSize,
        round,
      );

      allOutputs.push(currentPrompt);

      // Update loop node state with current round progress
      context.updateNode(node.id, {
        textOutput: currentPrompt,
        outputAssetIds: currentImages,
        loopState: {
          ...loopState,
          currentRound: round,
        },
      });

      // Execute connected downstream executable nodes
      for (const target of executableTargets) {
        context.throwIfCancelled?.();
        const targetDef = getNodeDefinition(target.type);
        if (targetDef.executable && targetDef.executor) {
          // Prepare target with updated prompt / reference image inputs
          const targetPatch: Partial<CanvasNodeData> = {};
          if (loopState.enablePrompt) {
            targetPatch.prompt = currentPrompt;
          }
          if (loopState.enableImage && currentImages.length > 0) {
            targetPatch.referencedAssetIds = currentImages;
          }
          context.updateNode(target.id, targetPatch);

          const targetNodeUpdated = { ...target, ...targetPatch };
          const result = await targetDef.executor(targetNodeUpdated, context);
          if (result.createdNodeIds) {
            createdNodeIds.push(...result.createdNodeIds);
          }
        }
      }
    };

    if (isParallel && count > 1) {
      // Bounded concurrency execution (up to 4 concurrent)
      const concurrency = Math.min(4, count);
      let nextRound = 1;
      const workers = Array.from({ length: concurrency }, async () => {
        while (nextRound <= count) {
          const round = nextRound++;
          await runRound(round);
        }
      });
      await Promise.all(workers);
    } else {
      // Serial execution
      for (let round = 1; round <= count; round++) {
        await runRound(round);
      }
    }

    const endedAt = new Date().toISOString();
    context.updateNode(node.id, {
      status: 'success',
      error: undefined,
      loopState: {
        ...loopState,
        currentRound: count,
      },
    });

    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: node.id,
      providerName: 'Loop Engine',
      model: `mode:${loopState.mode}`,
      status: 'success',
      message: `循环任务完成：已执行 ${count} 轮迭代`,
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
    });

    context.pushToast({
      tone: 'success',
      title: '循环执行完成',
      detail: `成功运行 ${count} 轮 (${isParallel ? '并发' : '串行'})`,
    });

    return {
      ok: true,
      outputs: {
        text: allOutputs,
        textOutput: allOutputs[allOutputs.length - 1] ?? '',
        imageAssetIds: upstreamImageAssetIds,
      },
      createdNodeIds,
    };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    context.updateNode(node.id, { status: 'error', error: errorMsg });
    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: node.id,
      providerName: 'Loop Engine',
      model: `mode:${loopState.mode}`,
      status: 'failed',
      message: `循环任务异常终止: ${errorMsg}`,
      startedAt,
      endedAt: new Date().toISOString(),
      error: errorMsg,
    });
    return {
      ok: false,
      error: errorMsg,
    };
  }
}
