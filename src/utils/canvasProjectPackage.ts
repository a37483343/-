import type {
  CanvasGenerationConfig,
  CanvasImageEditState,
  CanvasNodeData,
  Project,
} from '../types';
import type { PersistedWorkflowState } from '../store/workflow/workflowStoreTypes';
import { imageAssetRepository, type ImageAssetRecord } from './assetRepository';
import { canvasProjectRepository } from './projectRepository';
import { smartLayerDocumentAssetIds } from '../canvas/features/smart-layer/domain/smartLayerDocument';
import type { SmartLayerDocument, SmartLayerDocumentLayer } from '../canvas/features/smart-layer/domain/smartLayerTypes';
import { smartLayerDocumentRepository } from './smartLayerDocumentRepository';

export const CANVAS_PROJECT_PACKAGE_FORMAT = 'dark-ai-canvas-project-package';
export const CANVAS_PROJECT_PACKAGE_SCHEMA_VERSION = 2;
export const CANVAS_PROJECT_PACKAGE_EXTENSION = '.canvas-project.json';

interface CanvasProjectPackageAssetManifest {
  id: string;
  name: string;
  mimeType: string;
  width?: number;
  height?: number;
  thumbnailWidth?: number;
  thumbnailHeight?: number;
}

interface CanvasProjectPackageManifest {
  exportedAt: string;
  sourceProjectId: string;
  sourceProjectName: string;
  schemaVersion: number;
  counts: {
    nodes: number;
    edges: number;
    assets: number;
    missingAssets: number;
    smartLayerDocuments: number;
  };
  assets: CanvasProjectPackageAssetManifest[];
  missingAssetIds: string[];
}

export interface CanvasProjectPackagePayload {
  format: typeof CANVAS_PROJECT_PACKAGE_FORMAT;
  schemaVersion: typeof CANVAS_PROJECT_PACKAGE_SCHEMA_VERSION;
  manifest: CanvasProjectPackageManifest;
  project: Project;
  workflow: Partial<PersistedWorkflowState>;
  assets: ImageAssetRecord[];
  smartLayerDocuments: SmartLayerDocument[];
}

export interface CanvasProjectPackageExportResult {
  project: Project;
  payload: CanvasProjectPackagePayload;
  assetCount: number;
  missingAssetIds: string[];
}

export interface CanvasProjectPackageImportResult {
  project: Project;
  assetCount: number;
  missingAssetCount: number;
  nodeCount: number;
  edgeCount: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function uniqueStrings(values: Array<string | undefined>) {
  return Array.from(new Set(values.filter(Boolean) as string[]));
}

function sanitizeFileName(value: string) {
  const cleaned = value
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, ' ')
    .slice(0, 80);
  return cleaned || 'canvas-project';
}

function mimeTypeFromDataUrl(dataUrl: string) {
  return /^data:([^;,]+)/.exec(dataUrl)?.[1];
}

function assetManifestFromRecord(asset: ImageAssetRecord): CanvasProjectPackageAssetManifest {
  return {
    id: asset.id,
    name: asset.name,
    mimeType: asset.mimeType,
    width: asset.width,
    height: asset.height,
    thumbnailWidth: asset.thumbnailWidth ?? asset.previewWidth,
    thumbnailHeight: asset.thumbnailHeight ?? asset.previewHeight,
  };
}

function assetIdsFromImageEditState(state?: CanvasImageEditState) {
  return [
    ...(state?.layers ?? []).map((layer) => layer.assetId),
    ...(state?.resultAssetIds ?? []),
    ...(state?.revisions ?? []).flatMap((revision) => [
      revision.beforeAssetId,
      revision.afterAssetId,
    ]),
  ];
}

function assetIdsFromNode(node: CanvasNodeData) {
  return [
    node.assetId,
    ...(node.referencedAssetIds ?? []),
    ...(node.outputAssetIds ?? []),
    ...(node.generationConfig?.referenceAssetOrder ?? []),
    ...(node.generationHistory ?? []).map((item) => item.assetId),
    ...assetIdsFromImageEditState(node.imageEditState),
    node.smartLayerState?.sourceAssetId,
    node.smartLayerState?.previewAssetId,
  ];
}

export function collectWorkflowAssetIds(workflow: Partial<PersistedWorkflowState>) {
  return uniqueStrings((workflow.canvasNodes ?? []).flatMap(assetIdsFromNode));
}

function normalizeExportedWorkflow(raw: string) {
  const workflow = JSON.parse(raw) as Partial<PersistedWorkflowState>;
  if (!Array.isArray(workflow.canvasNodes) || !Array.isArray(workflow.canvasEdges)) {
    throw new Error('项目画布数据缺少 canvasNodes 或 canvasEdges。');
  }
  return workflow;
}

export async function createCanvasProjectPackage(projectId: string): Promise<CanvasProjectPackageExportResult> {
  const project = canvasProjectRepository.getProject(projectId);
  if (!project) {
    throw new Error('项目不存在，无法导出。');
  }

  const rawWorkflow = canvasProjectRepository.readProjectWorkflowRaw(projectId);
  if (!rawWorkflow) {
    throw new Error('项目还没有可导出的画布数据。');
  }

  const workflow = normalizeExportedWorkflow(rawWorkflow);
  const smartLayerDocuments = await smartLayerDocumentRepository.listForProject(projectId);
  const assetIds = uniqueStrings([
    ...collectWorkflowAssetIds(workflow),
    ...smartLayerDocuments.flatMap(smartLayerDocumentAssetIds),
  ]);
  const loadedAssets = await Promise.all(assetIds.map((assetId) => imageAssetRepository.getImageAsset(assetId)));
  const assets = loadedAssets.filter((asset): asset is ImageAssetRecord => Boolean(asset?.dataUrl));
  const exportedAssetIds = new Set(assets.map((asset) => asset.id));
  const missingAssetIds = assetIds.filter((assetId) => !exportedAssetIds.has(assetId));

  const payload: CanvasProjectPackagePayload = {
    format: CANVAS_PROJECT_PACKAGE_FORMAT,
    schemaVersion: CANVAS_PROJECT_PACKAGE_SCHEMA_VERSION,
    manifest: {
      exportedAt: new Date().toISOString(),
      sourceProjectId: project.id,
      sourceProjectName: project.name,
      schemaVersion: CANVAS_PROJECT_PACKAGE_SCHEMA_VERSION,
      counts: {
        nodes: workflow.canvasNodes?.length ?? 0,
        edges: workflow.canvasEdges?.length ?? 0,
        assets: assets.length,
        missingAssets: missingAssetIds.length,
        smartLayerDocuments: smartLayerDocuments.length,
      },
      assets: assets.map(assetManifestFromRecord),
      missingAssetIds,
    },
    project,
    workflow,
    assets,
    smartLayerDocuments,
  };

  return {
    project,
    payload,
    assetCount: assets.length,
    missingAssetIds,
  };
}

export async function downloadCanvasProjectPackage(projectId: string) {
  const result = await createCanvasProjectPackage(projectId);
  const blob = new Blob([JSON.stringify(result.payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = `${sanitizeFileName(result.project.name)}${CANVAS_PROJECT_PACKAGE_EXTENSION}`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
  return result;
}

export function normalizeCanvasProjectPackagePayload(value: unknown): CanvasProjectPackagePayload {
  if (!isRecord(value) ||
    value.format !== CANVAS_PROJECT_PACKAGE_FORMAT ||
    (value.schemaVersion !== 1 && value.schemaVersion !== CANVAS_PROJECT_PACKAGE_SCHEMA_VERSION)) {
    throw new Error('不是支持的画布项目包。');
  }
  if (!isRecord(value.project) || typeof value.project.name !== 'string') {
    throw new Error('项目包缺少 project 信息。');
  }
  if (!isRecord(value.workflow) ||
    !Array.isArray(value.workflow.canvasNodes) ||
    !Array.isArray(value.workflow.canvasEdges)) {
    throw new Error('项目包缺少 workflow.canvasNodes 或 workflow.canvasEdges。');
  }
  if (!Array.isArray(value.assets)) {
    throw new Error('项目包缺少 assets 列表。');
  }
  return {
    ...value,
    schemaVersion: CANVAS_PROJECT_PACKAGE_SCHEMA_VERSION,
    smartLayerDocuments: Array.isArray(value.smartLayerDocuments) ? value.smartLayerDocuments : [],
  } as unknown as CanvasProjectPackagePayload;
}

function normalizeImportedAsset(value: unknown) {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.dataUrl !== 'string') {
    return undefined;
  }
  if (!value.dataUrl.startsWith('data:')) {
    return undefined;
  }
  const createdAt = typeof value.createdAt === 'string' ? value.createdAt : new Date().toISOString();
  const name = typeof value.name === 'string' && value.name.trim() ? value.name.trim() : value.id;
  return {
    ...value,
    id: value.id,
    name,
    mimeType: typeof value.mimeType === 'string' && value.mimeType.trim()
      ? value.mimeType.trim()
      : mimeTypeFromDataUrl(value.dataUrl) ?? 'application/octet-stream',
    dataUrl: value.dataUrl,
    createdAt,
  } as ImageAssetRecord;
}

function rewriteOptionalAssetId(assetId: string | undefined, assetIdMap: Map<string, string>) {
  return assetId ? assetIdMap.get(assetId) : undefined;
}

function rewriteAssetIdList(assetIds: string[] | undefined, assetIdMap: Map<string, string>) {
  const rewritten = uniqueStrings((assetIds ?? []).map((assetId) => rewriteOptionalAssetId(assetId, assetIdMap)));
  return rewritten.length ? rewritten : undefined;
}

function rewriteGenerationConfigAssets(
  config: CanvasGenerationConfig | undefined,
  assetIdMap: Map<string, string>,
) {
  if (!config?.referenceAssetOrder?.length) {
    return config;
  }
  const referenceAssetOrder = rewriteAssetIdList(config.referenceAssetOrder, assetIdMap);
  return {
    ...config,
    referenceAssetOrder,
  };
}

function rewriteImageEditStateAssets(
  state: CanvasImageEditState | undefined,
  assetIdMap: Map<string, string>,
) {
  if (!state) {
    return undefined;
  }

  const layers = (state.layers ?? []).flatMap((layer) => {
    const assetId = rewriteOptionalAssetId(layer.assetId, assetIdMap);
    return assetId ? [{ ...layer, assetId }] : [];
  });
  const resultAssetIds = rewriteAssetIdList(state.resultAssetIds, assetIdMap);
  const revisions = (state.revisions ?? []).flatMap((revision) => {
    const beforeAssetId = rewriteOptionalAssetId(revision.beforeAssetId, assetIdMap);
    const afterAssetId = rewriteOptionalAssetId(revision.afterAssetId, assetIdMap);
    return beforeAssetId && afterAssetId ? [{ ...revision, beforeAssetId, afterAssetId }] : [];
  });
  const activeLayerId = state.activeLayerId && layers.some((layer) => layer.id === state.activeLayerId)
    ? state.activeLayerId
    : layers.at(-1)?.id;
  const activeRevisionId = state.activeRevisionId && revisions.some((revision) => revision.id === state.activeRevisionId)
    ? state.activeRevisionId
    : revisions.at(-1)?.id;

  if (!layers.length && !resultAssetIds?.length && !revisions.length && !state.draftMask && !state.maskSnapshots?.length) {
    return undefined;
  }

  return {
    ...state,
    layers,
    activeLayerId,
    resultAssetIds,
    revisions,
    activeRevisionId,
  } satisfies CanvasImageEditState;
}

function rewriteNodeAssets(
  node: CanvasNodeData,
  assetIdMap: Map<string, string>,
  documentIdMap: Map<string, string>,
): CanvasNodeData {
  const generationHistory = (node.generationHistory ?? []).flatMap((item) => {
    const assetId = rewriteOptionalAssetId(item.assetId, assetIdMap);
    return assetId ? [{ ...item, assetId }] : [];
  });

  return {
    ...node,
    assetId: rewriteOptionalAssetId(node.assetId, assetIdMap),
    referencedAssetIds: rewriteAssetIdList(node.referencedAssetIds, assetIdMap),
    outputAssetIds: rewriteAssetIdList(node.outputAssetIds, assetIdMap) ?? [],
    generationConfig: rewriteGenerationConfigAssets(node.generationConfig, assetIdMap),
    generationHistory: generationHistory.length ? generationHistory : undefined,
    imageEditState: rewriteImageEditStateAssets(node.imageEditState, assetIdMap),
    smartLayerState: node.smartLayerState ? {
      ...node.smartLayerState,
      sourceAssetId: rewriteOptionalAssetId(node.smartLayerState.sourceAssetId, assetIdMap),
      previewAssetId: rewriteOptionalAssetId(node.smartLayerState.previewAssetId, assetIdMap),
      documentId: node.smartLayerState.documentId
        ? documentIdMap.get(node.smartLayerState.documentId)
        : undefined,
      status: node.smartLayerState.documentId && !documentIdMap.has(node.smartLayerState.documentId)
        ? 'needs-review'
        : node.smartLayerState.status,
    } : undefined,
  };
}

function rewriteWorkflowAssets(
  workflow: Partial<PersistedWorkflowState>,
  assetIdMap: Map<string, string>,
  documentIdMap: Map<string, string>,
): Partial<PersistedWorkflowState> {
  const next = JSON.parse(JSON.stringify(workflow)) as Partial<PersistedWorkflowState>;
  next.canvasNodes = (next.canvasNodes ?? []).map((node) => rewriteNodeAssets(node, assetIdMap, documentIdMap));
  return next;
}

function normalizeImportedSmartLayerDocument(value: unknown): SmartLayerDocument | undefined {
  if (!isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.projectId !== 'string' ||
    typeof value.sourceAssetId !== 'string' ||
    !Array.isArray(value.layers) ||
    typeof value.width !== 'number' ||
    typeof value.height !== 'number') {
    return undefined;
  }
  return value as unknown as SmartLayerDocument;
}

function rewriteSmartLayerDocumentLayer(
  layer: SmartLayerDocumentLayer,
  assetIdMap: Map<string, string>,
): SmartLayerDocumentLayer | undefined {
  if (layer.type === 'background') {
    const assetId = rewriteOptionalAssetId(layer.assetId, assetIdMap);
    return assetId ? { ...layer, assetId } : undefined;
  }
  if (layer.type === 'object') {
    const assetId = rewriteOptionalAssetId(layer.assetId, assetIdMap);
    return assetId ? {
      ...layer,
      assetId,
      maskAssetId: rewriteOptionalAssetId(layer.maskAssetId, assetIdMap),
    } : undefined;
  }
  if (layer.type === 'text') {
    return {
      ...layer,
      originalRasterAssetId: rewriteOptionalAssetId(layer.originalRasterAssetId, assetIdMap),
    };
  }
  return layer;
}

export function rewriteSmartLayerDocument(
  document: SmartLayerDocument,
  projectId: string,
  nextDocumentId: string,
  assetIdMap: Map<string, string>,
): SmartLayerDocument | undefined {
  const sourceAssetId = rewriteOptionalAssetId(document.sourceAssetId, assetIdMap);
  if (!sourceAssetId) return undefined;
  const layers = document.layers
    .map((layer) => rewriteSmartLayerDocumentLayer(layer, assetIdMap))
    .filter((layer): layer is SmartLayerDocumentLayer => Boolean(layer));
  if (!layers.some((layer) => layer.type === 'background')) return undefined;
  const retainedLayerIds = new Set(layers.map((layer) => layer.id));
  return {
    ...document,
    id: nextDocumentId,
    projectId,
    sourceAssetId,
    previewAssetId: rewriteOptionalAssetId(document.previewAssetId, assetIdMap),
    layers,
    selectedLayerIds: document.selectedLayerIds?.filter((layerId) => retainedLayerIds.has(layerId)),
    updatedAt: new Date().toISOString(),
  };
}

function uniqueImportedProjectName(sourceName: string) {
  const baseName = sourceName.trim() || '导入项目';
  const existingNames = new Set(canvasProjectRepository.readProjects().map((project) => project.name));
  if (!existingNames.has(baseName)) {
    return baseName;
  }
  const importedBase = `${baseName} 导入`;
  if (!existingNames.has(importedBase)) {
    return importedBase;
  }
  for (let index = 2; index < 1000; index += 1) {
    const candidate = `${importedBase} ${index}`;
    if (!existingNames.has(candidate)) {
      return candidate;
    }
  }
  return `${importedBase} ${Date.now()}`;
}

export async function importCanvasProjectPackage(file: File): Promise<CanvasProjectPackageImportResult> {
  const payload = normalizeCanvasProjectPackagePayload(JSON.parse(await file.text()));
  const seenImportedAssetIds = new Set<string>();
  const importedAssets = payload.assets.flatMap((asset) => {
    const normalized = normalizeImportedAsset(asset);
    if (!normalized || seenImportedAssetIds.has(normalized.id)) {
      return [];
    }
    seenImportedAssetIds.add(normalized.id);
    return [normalized];
  });
  const assetIdMap = new Map<string, string>();
  const now = new Date().toISOString();
  const assetsToSave = importedAssets.map((asset) => {
    const nextId = imageAssetRepository.createAssetId('imported-asset');
    assetIdMap.set(asset.id, nextId);
    return {
      ...asset,
      id: nextId,
      createdAt: now,
    };
  });

  let project: Project | undefined;
  const savedDocumentIds: string[] = [];
  try {
    await Promise.all(assetsToSave.map((asset) => imageAssetRepository.saveImageAsset(asset)));

    project = canvasProjectRepository.createProject(uniqueImportedProjectName(payload.project.name));
    const importedDocuments = payload.smartLayerDocuments
      .map(normalizeImportedSmartLayerDocument)
      .filter((document): document is SmartLayerDocument => Boolean(document));
    const documentIdMap = new Map<string, string>();
    const documentsToSave = importedDocuments.flatMap((document) => {
      const nextId = `smart-layer-document-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const rewritten = rewriteSmartLayerDocument(document, project!.id, nextId, assetIdMap);
      if (rewritten) documentIdMap.set(document.id, nextId);
      return rewritten ? [rewritten] : [];
    });
    for (const document of documentsToSave) {
      await smartLayerDocumentRepository.save(document);
      savedDocumentIds.push(document.id);
    }
    const workflow = rewriteWorkflowAssets(payload.workflow, assetIdMap, documentIdMap);
    canvasProjectRepository.writeProjectWorkflowState(project.id, workflow);
    canvasProjectRepository.markProjectSaved(project.id);

    const referencedAssetIds = uniqueStrings([
      ...collectWorkflowAssetIds(payload.workflow),
      ...importedDocuments.flatMap(smartLayerDocumentAssetIds),
    ]);
    return {
      project,
      assetCount: assetsToSave.length,
      missingAssetCount: referencedAssetIds.filter((assetId) => !assetIdMap.has(assetId)).length,
      nodeCount: workflow.canvasNodes?.length ?? 0,
      edgeCount: workflow.canvasEdges?.length ?? 0,
    };
  } catch (error) {
    await Promise.allSettled(savedDocumentIds.map((documentId) => smartLayerDocumentRepository.delete(documentId)));
    await imageAssetRepository.deleteImageAssets(assetsToSave.map((asset) => asset.id)).catch(() => undefined);
    if (project) {
      canvasProjectRepository.removeProjectWorkflowState(project.id);
      canvasProjectRepository.removeProject(project.id);
    }
    throw error;
  }
}
