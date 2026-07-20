import { runSmartLayerPipeline } from '../../features/smart-layer/services/runSmartLayerPipeline';
import {
  SMART_LAYER_SCHEMA_VERSION,
  type CanvasSmartLayerState,
  type SmartLayerProcessingStatus,
} from '../../features/smart-layer/domain/smartLayerTypes';
import { previewAssetIdsForGeneratorSource } from '../../generatorInputSources';
import { createCanvasRuntimeId } from '../runtimeIds';
import { PORTS } from '../ports';
import type { CanvasNodeData, CanvasRunContext, CanvasRunResult } from '../../../types';
import { getImageAsset, withImageDimensions } from '../../../utils/assetRepository';

function sourceFingerprint(dataUrl: string) {
  let hash = 0x811c9dc5;
  const stride = Math.max(1, Math.floor(dataUrl.length / 16_384));
  for (let index = 0; index < dataUrl.length; index += stride) {
    hash ^= dataUrl.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `fnv1a-${(hash >>> 0).toString(16)}-${dataUrl.length}`;
}

function sourceAssetIds(node: CanvasNodeData, context: CanvasRunContext) {
  const incoming = context.edges
    .filter((edge) => edge.toNodeId === node.id && edge.toPortId === PORTS.imageIn)
    .flatMap((edge) => previewAssetIdsForGeneratorSource(
      context.nodes.find((candidate) => candidate.id === edge.fromNodeId),
    ));
  return Array.from(new Set([
    ...incoming,
    ...(node.referencedAssetIds ?? []),
    node.smartLayerState?.sourceAssetId,
    node.assetId,
  ].filter(Boolean) as string[]));
}

function runningState(
  current: CanvasSmartLayerState | undefined,
  input: { jobId: string; phase: SmartLayerProcessingStatus; progress: number; message: string; now: string },
): CanvasSmartLayerState {
  return {
    ...current,
    schemaVersion: SMART_LAYER_SCHEMA_VERSION,
    status: input.phase,
    job: {
      id: input.jobId,
      phase: input.phase,
      progress: input.progress,
      message: input.message,
      startedAt: current?.job?.id === input.jobId ? current.job.startedAt : input.now,
      updatedAt: input.now,
    },
  };
}

export async function runSmartLayerNode(
  node: CanvasNodeData,
  context: CanvasRunContext,
): Promise<CanvasRunResult> {
  const assetIds = sourceAssetIds(node, context);
  const source = await getImageAsset(assetIds[0]);
  if (!source?.dataUrl || !source.mimeType.startsWith('image/')) {
    return { ok: false, error: '智能分层节点没有收到可读取的源图片。' };
  }
  context.throwIfCancelled?.();
  const sourceWithDimensions = source.width && source.height ? source : await withImageDimensions(source);
  if (!sourceWithDimensions.width || !sourceWithDimensions.height) {
    return { ok: false, error: '无法读取源图片尺寸，不能建立分层文档。' };
  }
  const sourceReady = {
    ...sourceWithDimensions,
    width: sourceWithDimensions.width,
    height: sourceWithDimensions.height,
  };

  const now = new Date().toISOString();
  const jobId = createCanvasRuntimeId('smart-layer-job');
  const startedState = runningState(node.smartLayerState, {
    jobId,
    phase: 'analyzing',
    progress: 0.08,
    message: '正在建立源图片分析任务…',
    now,
  });
  context.updateNode(node.id, { status: 'running', error: undefined, smartLayerState: startedState });
  context.addLog({
    id: createCanvasRuntimeId('log'),
    nodeId: node.id,
    providerName: 'Smart Layer',
    model: 'document-v1',
    status: 'started',
    message: `开始智能分层：${source.name}`,
    startedAt: now,
  });

  let progressState = startedState;
  try {
    const documentId = createCanvasRuntimeId('smart-layer-document');
    const sourceHash = sourceFingerprint(source.dataUrl);
    const pipeline = await runSmartLayerPipeline({
      documentId,
      projectId: context.projectId ?? 'default',
      sourceHash,
      source: sourceReady,
      currentState: node.smartLayerState,
      textProviders: context.textProviders,
      imageProviders: context.imageProviders,
      signal: context.signal,
      onProgress: (progress) => {
        progressState = runningState(progressState, {
          jobId,
          phase: progress.phase,
          progress: progress.progress,
          message: progress.message,
          now: new Date().toISOString(),
        });
        context.updateNode(node.id, { smartLayerState: progressState });
      },
    });
    context.throwIfCancelled?.();

    const completedAt = new Date().toISOString();
    const nextState: CanvasSmartLayerState = {
      ...pipeline.state,
      job: {
        id: jobId,
        phase: pipeline.state.status,
        progress: 1,
        message: pipeline.state.status === 'ready'
          ? '智能分层完成。'
          : '智能分层完成，请检查低置信度项目。',
        startedAt: startedState.job?.startedAt ?? now,
        updatedAt: completedAt,
        completedAt,
      },
    };
    context.updateNode(node.id, {
      smartLayerState: nextState,
      assetId: source.id,
      outputAssetIds: [pipeline.document.previewAssetId ?? source.id],
    });
    context.addLog({
      id: createCanvasRuntimeId('log'),
      nodeId: node.id,
      providerName: 'Smart Layer',
      model: pipeline.state.analysisModel ?? 'smart-layer-v1',
      status: 'success',
      message: `智能分层完成：${pipeline.state.textLayerCount ?? 0} 个文字图层。`,
      startedAt: now,
      endedAt: completedAt,
      durationMs: Date.parse(completedAt) - Date.parse(now),
    });
    return {
      ok: true,
      outputs: { imageAssetIds: [pipeline.document.previewAssetId ?? source.id] },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : '智能分层文档保存失败。';
    const failedAt = new Date().toISOString();
    context.updateNode(node.id, {
      smartLayerState: {
        ...progressState,
        status: 'error',
        job: {
          ...progressState.job!,
          phase: 'error',
          progress: progressState.job?.progress ?? 0,
          error: message,
          updatedAt: failedAt,
          completedAt: failedAt,
        },
      },
    });
    return { ok: false, error: message };
  }
}
