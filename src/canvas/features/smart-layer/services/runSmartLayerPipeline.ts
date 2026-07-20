import type { ImageProviderConfig } from '../../../../types';
import type { ProviderConfig } from '../../../../services/llm';
import type { ImageAssetRecord } from '../../../../utils/assetRepository';
import { saveSmartLayerDocument } from '../../../../utils/smartLayerDocumentRepository';
import { appendSmartLayerLayers, createSmartLayerDocument, smartLayerStateFromDocument } from '../domain/smartLayerDocument';
import type { CanvasSmartLayerState, SmartLayerDocument, SmartLayerProcessingStatus } from '../domain/smartLayerTypes';
import { analyzeSmartLayerImage } from './smartLayerAnalysis';
import { repairSmartLayerBackground } from './smartLayerBackgroundRepair';
import { segmentSmartLayerObjects } from './smartLayerSegmentation';
import { runSmartLayerProgressPhase } from './smartLayerProgress';

export interface SmartLayerPipelineProgress {
  phase: SmartLayerProcessingStatus;
  progress: number;
  message: string;
}

function readyTextProvider(provider?: ProviderConfig) {
  return Boolean(provider?.baseUrl.trim() && provider.apiKey.trim() && provider.model.trim());
}

function readyImageProvider(provider?: ImageProviderConfig) {
  return Boolean(provider?.baseUrl.trim() && provider.apiKey.trim() && provider.model.trim());
}

export async function runSmartLayerPipeline(input: {
  documentId: string;
  projectId: string;
  sourceHash: string;
  source: ImageAssetRecord & { width: number; height: number };
  currentState?: CanvasSmartLayerState;
  textProviders: ProviderConfig[];
  imageProviders: ImageProviderConfig[];
  signal?: AbortSignal;
  onProgress?: (progress: SmartLayerPipelineProgress) => void;
}): Promise<{ document: SmartLayerDocument; state: CanvasSmartLayerState }> {
  const analysisProvider = input.textProviders.find((provider) => (
    provider.id === input.currentState?.analysisProviderId && readyTextProvider(provider)
  )) ?? input.textProviders.find(readyTextProvider);
  if (!analysisProvider) {
    throw new Error('请先配置一个支持图片输入的文字/视觉 Provider，再运行智能分层。');
  }
  const inpaintProvider = input.imageProviders.find((provider) => (
    provider.id === input.currentState?.inpaintProviderId && readyImageProvider(provider)
  )) ?? input.imageProviders.find(readyImageProvider);
  if (!inpaintProvider) {
    throw new Error('请先配置图片 Provider，用于移除原文字并修复干净背景。');
  }

  const analysis = await runSmartLayerProgressPhase({
    phase: 'analyzing',
    startProgress: 0.12,
    endProgress: 0.42,
    message: '正在识别文字、版面与主体…',
    onProgress: input.onProgress,
    task: () => analyzeSmartLayerImage({
      provider: analysisProvider,
      model: input.currentState?.analysisModel,
      image: {
        name: input.source.name,
        mimeType: input.source.mimeType,
        dataUrl: input.source.dataUrl,
        width: input.source.width,
        height: input.source.height,
      },
      signal: input.signal,
    }),
  });

  const editableObjectCandidates = analysis.objectCandidates.filter((candidate) => candidate.editable);
  const repaired = await runSmartLayerProgressPhase({
    phase: 'repairing-background',
    startProgress: 0.46,
    endProgress: 0.69,
    message: '正在移除原文字和可移动主体，并修复干净背景…',
    onProgress: input.onProgress,
    task: () => repairSmartLayerBackground({
      provider: inpaintProvider,
      model: input.currentState?.inpaintModel,
      source: input.source,
      removeBounds: [
        ...analysis.textLayers.map((layer) => layer.bounds),
        ...editableObjectCandidates.map((candidate) => candidate.bounds),
      ],
      signal: input.signal,
    }),
  });

  const segmentation = await runSmartLayerProgressPhase({
    phase: 'segmenting',
    startProgress: 0.72,
    endProgress: 0.86,
    message: '正在生成主体软蒙版和透明对象层…',
    onProgress: input.onProgress,
    intervalMs: 800,
    task: () => segmentSmartLayerObjects({
      source: input.source,
      repairedBackground: repaired.asset,
      candidates: editableObjectCandidates,
      signal: input.signal,
    }),
  });

  input.onProgress?.({ phase: 'composing', progress: 0.88, message: '正在建立可编辑文字与主体图层…' });

  const now = new Date().toISOString();
  let document = createSmartLayerDocument({
    id: input.documentId,
    projectId: input.projectId,
    sourceAssetId: input.source.id,
    sourceHash: input.sourceHash,
    width: input.source.width,
    height: input.source.height,
    backgroundAssetId: repaired.asset.id,
    now,
  });
  document = appendSmartLayerLayers(document, segmentation.objectLayers, now);
  document = appendSmartLayerLayers(document, analysis.textLayers, now);
  const warnings = [
    ...analysis.warnings,
    ...(repaired.warning ? [repaired.warning] : []),
    ...segmentation.warnings,
  ];
  document = {
    ...document,
    previewAssetId: input.source.id,
    analysis: {
      providerLabel: analysis.providerLabel,
      model: analysis.model,
      textCandidateCount: analysis.textLayers.length,
      objectCandidates: analysis.objectCandidates,
      warnings,
      createdAt: now,
    },
  };
  input.onProgress?.({ phase: 'composing', progress: 0.95, message: '正在保存分层文档与预览…' });
  await saveSmartLayerDocument(document);
  const state = {
    ...smartLayerStateFromDocument(document, input.currentState),
    analysisProviderId: analysisProvider.id,
    analysisModel: analysis.model,
    inpaintProviderId: inpaintProvider.id,
    inpaintModel: input.currentState?.inpaintModel || inpaintProvider.model,
    status: warnings.length ? 'needs-review' as const : 'ready' as const,
    needsReviewCount: (smartLayerStateFromDocument(document).needsReviewCount ?? 0) + warnings.length,
  };
  input.onProgress?.({ phase: state.status, progress: 1, message: warnings.length ? '分层完成，请检查低置信度项目。' : '智能分层完成。' });
  return { document, state };
}
