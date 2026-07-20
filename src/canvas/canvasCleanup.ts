import type { CanvasGenerationHistoryItem, CanvasImageEditState, CanvasNodeData } from '../types';
import { deleteImageAssets, listImageAssets } from '../utils/assetRepository';
import { canvasProjectRepository } from '../utils/projectRepository';
import { readRawStorage } from '../utils/storage';
import { smartLayerDocumentAssetIds } from './features/smart-layer/domain/smartLayerDocument';
import { smartLayerDocumentRepository } from '../utils/smartLayerDocumentRepository';

interface StoredWorkflowAssetNode {
  assetId?: string;
  referencedAssetIds?: string[];
  outputAssetIds?: string[];
  generationHistory?: CanvasGenerationHistoryItem[];
  imageEditState?: {
    layers?: Array<{ assetId?: string }>;
    resultAssetIds?: string[];
    revisions?: Array<{ beforeAssetId?: string; afterAssetId?: string }>;
  };
  smartLayerState?: {
    sourceAssetId?: string;
    previewAssetId?: string;
    documentId?: string;
  };
}

interface StoredWorkflowAssetState {
  canvasNodes?: StoredWorkflowAssetNode[];
}

interface StoredStudioAssetRef {
  assetId?: string;
}

export interface CanvasCleanupResult {
  cleanedNodes: CanvasNodeData[];
  changedNodeIds: string[];
  removedHistoryItems: number;
  removedInvalidAssetRefs: number;
  deletedOrphanAssets: number;
  deletedOrphanSmartLayerDocuments: number;
  totalIndexedAssets: number;
  retainedAssetRefs: number;
}

const STUDIO_IMAGE_RESULTS_STORAGE_PREFIX = 'dark-ai-studio-image-results-v1:';
const STUDIO_REFERENCE_IMAGES_STORAGE_PREFIX = 'dark-ai-studio-reference-images-v1:';
const STUDIO_ASSET_STORAGE_PREFIXES = [
  STUDIO_IMAGE_RESULTS_STORAGE_PREFIX,
  STUDIO_REFERENCE_IMAGES_STORAGE_PREFIX,
];

function uniqueIds(ids: Array<string | undefined>) {
  return Array.from(new Set(ids.filter(Boolean) as string[]));
}

function assetIdsFromNodes(nodes: StoredWorkflowAssetNode[]) {
  return uniqueIds(nodes.flatMap((node) => [
    node.assetId,
    ...(node.referencedAssetIds ?? []),
    ...(node.outputAssetIds ?? []),
    ...(node.generationHistory ?? []).map((item) => item.assetId),
    ...(node.imageEditState?.layers ?? []).map((layer) => layer.assetId),
    ...(node.imageEditState?.resultAssetIds ?? []),
    ...(node.imageEditState?.revisions ?? []).flatMap((revision) => [
      revision.beforeAssetId,
      revision.afterAssetId,
    ]),
    node.smartLayerState?.sourceAssetId,
    node.smartLayerState?.previewAssetId,
  ]));
}

function smartLayerDocumentIdsFromNodes(nodes: StoredWorkflowAssetNode[]) {
  return uniqueIds(nodes.map((node) => node.smartLayerState?.documentId));
}

function readWorkflowAssetIds(projectId: string) {
  const raw = canvasProjectRepository.readProjectWorkflowRaw(projectId);
  if (!raw) {
    return [];
  }

  try {
    const state = JSON.parse(raw) as StoredWorkflowAssetState;
    return assetIdsFromNodes(Array.isArray(state.canvasNodes) ? state.canvasNodes : []);
  } catch {
    return [];
  }
}

function readWorkflowSmartLayerDocumentIds(projectId: string) {
  const raw = canvasProjectRepository.readProjectWorkflowRaw(projectId);
  if (!raw) return [];
  try {
    const state = JSON.parse(raw) as StoredWorkflowAssetState;
    return smartLayerDocumentIdsFromNodes(Array.isArray(state.canvasNodes) ? state.canvasNodes : []);
  } catch {
    return [];
  }
}

function readStorageKeysWithPrefix(prefix: string) {
  if (typeof window === 'undefined') {
    return [];
  }

  try {
    return Array.from({ length: window.localStorage.length }, (_, index) => window.localStorage.key(index))
      .filter((key): key is string => Boolean(key?.startsWith(prefix)));
  } catch {
    return [];
  }
}

function assetIdsFromStoredStudioRecords(raw: string | null) {
  if (!raw) {
    return [];
  }

  try {
    const records = JSON.parse(raw) as StoredStudioAssetRef[];
    return uniqueIds(Array.isArray(records) ? records.map((record) => record.assetId) : []);
  } catch {
    return [];
  }
}

function readStudioAssetIds() {
  return uniqueIds(STUDIO_ASSET_STORAGE_PREFIXES.flatMap((prefix) => (
    readStorageKeysWithPrefix(prefix).flatMap((key) => assetIdsFromStoredStudioRecords(readRawStorage(key)))
  )));
}

function imageEditAssetIds(state?: CanvasImageEditState) {
  return uniqueIds([
    ...(state?.layers ?? []).map((layer) => layer.assetId),
    ...(state?.resultAssetIds ?? []),
    ...(state?.revisions ?? []).flatMap((revision) => [
      revision.beforeAssetId,
      revision.afterAssetId,
    ]),
  ]);
}

function pruneImageEditState(state: CanvasImageEditState | undefined, existingAssetIds: Set<string>) {
  if (!state) {
    return undefined;
  }

  const layers = (state.layers ?? []).filter((layer) => existingAssetIds.has(layer.assetId));
  const resultAssetIds = uniqueIds(state.resultAssetIds ?? [])
    .filter((assetId) => existingAssetIds.has(assetId));
  const revisions = (state.revisions ?? [])
    .filter((revision) => (
      existingAssetIds.has(revision.beforeAssetId) &&
      existingAssetIds.has(revision.afterAssetId)
    ));
  const activeLayerId = state.activeLayerId && layers.some((layer) => layer.id === state.activeLayerId)
    ? state.activeLayerId
    : layers.at(-1)?.id;
  const activeRevisionId = state.activeRevisionId && revisions.some((revision) => revision.id === state.activeRevisionId)
    ? state.activeRevisionId
    : revisions.at(-1)?.id;
  const activeMaskSnapshotId = state.activeMaskSnapshotId &&
    state.maskSnapshots?.some((snapshot) => snapshot.id === state.activeMaskSnapshotId)
    ? state.activeMaskSnapshotId
    : undefined;
  if (!layers.length && !resultAssetIds.length && !revisions.length && !state.draftMask && !state.maskSnapshots?.length) {
    return undefined;
  }

  return {
    ...state,
    layers,
    activeLayerId,
    resultAssetIds,
    draftMask: state.draftMask,
    maskSnapshots: state.maskSnapshots,
    activeMaskSnapshotId,
    revisions,
    activeRevisionId,
  } satisfies CanvasImageEditState;
}

function pruneNodeAssetRefs(node: CanvasNodeData, existingAssetIds: Set<string>) {
  const referencedAssetIds = uniqueIds(node.referencedAssetIds ?? [])
    .filter((assetId) => existingAssetIds.has(assetId));
  const outputAssetIds = uniqueIds(node.outputAssetIds ?? [])
    .filter((assetId) => existingAssetIds.has(assetId));
  const generationHistory = (node.generationHistory ?? [])
    .filter((item) => item.assetId && existingAssetIds.has(item.assetId))
    .filter((item, index, items) => items.findIndex((candidate) => candidate.assetId === item.assetId) === index);
  const assetId = node.assetId && existingAssetIds.has(node.assetId) ? node.assetId : undefined;
  const imageEditState = pruneImageEditState(node.imageEditState, existingAssetIds);
  const smartLayerState = node.smartLayerState ? {
    ...node.smartLayerState,
    sourceAssetId: node.smartLayerState.sourceAssetId && existingAssetIds.has(node.smartLayerState.sourceAssetId)
      ? node.smartLayerState.sourceAssetId
      : undefined,
    previewAssetId: node.smartLayerState.previewAssetId && existingAssetIds.has(node.smartLayerState.previewAssetId)
      ? node.smartLayerState.previewAssetId
      : undefined,
  } : undefined;

  const removedReferenceRefs = (node.referencedAssetIds ?? []).length - referencedAssetIds.length;
  const removedOutputRefs = (node.outputAssetIds ?? []).length - outputAssetIds.length;
  const removedHistoryItems = (node.generationHistory ?? []).length - generationHistory.length;
  const removedDirectRefs = node.assetId && !assetId ? 1 : 0;
  const removedImageEditRefs = imageEditAssetIds(node.imageEditState).length - imageEditAssetIds(imageEditState).length;

  return {
    node: {
      ...node,
      assetId,
      referencedAssetIds: referencedAssetIds.length ? referencedAssetIds : undefined,
      outputAssetIds,
      generationHistory: generationHistory.length ? generationHistory : undefined,
      imageEditState,
      smartLayerState,
    },
    removedHistoryItems,
    removedInvalidAssetRefs: removedReferenceRefs + removedOutputRefs + removedDirectRefs + removedImageEditRefs,
  };
}

function sameNodeAssetRefs(left: CanvasNodeData, right: CanvasNodeData) {
  return left.assetId === right.assetId &&
    JSON.stringify(left.referencedAssetIds ?? []) === JSON.stringify(right.referencedAssetIds ?? []) &&
    JSON.stringify(left.outputAssetIds ?? []) === JSON.stringify(right.outputAssetIds ?? []) &&
    JSON.stringify(left.generationHistory ?? []) === JSON.stringify(right.generationHistory ?? []) &&
    JSON.stringify(left.imageEditState ?? {}) === JSON.stringify(right.imageEditState ?? {}) &&
    JSON.stringify(left.smartLayerState ?? {}) === JSON.stringify(right.smartLayerState ?? {});
}

export async function cleanupCanvasStorage({
  currentProjectId,
  currentNodes,
}: {
  currentProjectId?: string;
  currentNodes: CanvasNodeData[];
}): Promise<CanvasCleanupResult> {
  const indexedAssets = await listImageAssets();
  const existingAssetIds = new Set(indexedAssets.map((asset) => asset.id));

  let removedHistoryItems = 0;
  let removedInvalidAssetRefs = 0;
  const cleanedNodes = currentNodes.map((node) => {
    const result = pruneNodeAssetRefs(node, existingAssetIds);
    removedHistoryItems += result.removedHistoryItems;
    removedInvalidAssetRefs += result.removedInvalidAssetRefs;
    return result.node;
  });
  const changedNodeIds = cleanedNodes
    .filter((node, index) => !sameNodeAssetRefs(currentNodes[index], node))
    .map((node) => node.id);

  const retainedAssetIds = new Set<string>();
  const projects = canvasProjectRepository.readProjects();
  projects.forEach((project) => {
    const ids = project.id === currentProjectId
      ? assetIdsFromNodes(cleanedNodes)
      : readWorkflowAssetIds(project.id);
    ids.forEach((assetId) => {
      if (existingAssetIds.has(assetId)) {
        retainedAssetIds.add(assetId);
      }
    });
  });

  let deletedOrphanSmartLayerDocuments = 0;
  const smartLayerDocumentsByProject = await Promise.all(projects.map(async (project) => ({
    project,
    documents: await smartLayerDocumentRepository.listForProject(project.id).catch(() => []),
  })));
  for (const { project, documents } of smartLayerDocumentsByProject) {
    const referencedDocumentIds = new Set(project.id === currentProjectId
      ? smartLayerDocumentIdsFromNodes(cleanedNodes)
      : readWorkflowSmartLayerDocumentIds(project.id));
    for (const document of documents) {
      if (!referencedDocumentIds.has(document.id)) {
        await smartLayerDocumentRepository.delete(document.id).catch(() => undefined);
        deletedOrphanSmartLayerDocuments += 1;
        continue;
      }
      smartLayerDocumentAssetIds(document).forEach((assetId) => {
        if (existingAssetIds.has(assetId)) retainedAssetIds.add(assetId);
      });
    }
  }

  assetIdsFromNodes(cleanedNodes).forEach((assetId) => {
    if (existingAssetIds.has(assetId)) {
      retainedAssetIds.add(assetId);
    }
  });

  // Studio image results and reference uploads share the same IndexedDB asset store.
  // Canvas cleanup must not treat those project workbench images as orphaned canvas assets.
  readStudioAssetIds().forEach((assetId) => {
    if (existingAssetIds.has(assetId)) {
      retainedAssetIds.add(assetId);
    }
  });

  const orphanAssetIds = indexedAssets
    .map((asset) => asset.id)
    .filter((assetId) => !retainedAssetIds.has(assetId));
  await deleteImageAssets(orphanAssetIds);

  return {
    cleanedNodes,
    changedNodeIds,
    removedHistoryItems,
    removedInvalidAssetRefs,
    deletedOrphanAssets: orphanAssetIds.length,
    deletedOrphanSmartLayerDocuments,
    totalIndexedAssets: indexedAssets.length,
    retainedAssetRefs: retainedAssetIds.size,
  };
}
