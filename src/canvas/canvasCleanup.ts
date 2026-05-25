import type { CanvasGenerationHistoryItem, CanvasNodeData } from '../types';
import { deleteImageAssets, listImageAssets } from '../utils/assetRepository';
import { projectWorkflowStorageKey, readProjects } from '../utils/projectRepository';
import { readRawStorage } from '../utils/storage';

interface StoredWorkflowAssetNode {
  assetId?: string;
  referencedAssetIds?: string[];
  outputAssetIds?: string[];
  generationHistory?: CanvasGenerationHistoryItem[];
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
  ]));
}

function readWorkflowAssetIds(projectId: string) {
  const raw = readRawStorage(projectWorkflowStorageKey(projectId));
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

function pruneNodeAssetRefs(node: CanvasNodeData, existingAssetIds: Set<string>) {
  const referencedAssetIds = uniqueIds(node.referencedAssetIds ?? [])
    .filter((assetId) => existingAssetIds.has(assetId));
  const outputAssetIds = uniqueIds(node.outputAssetIds ?? [])
    .filter((assetId) => existingAssetIds.has(assetId));
  const generationHistory = (node.generationHistory ?? [])
    .filter((item) => item.assetId && existingAssetIds.has(item.assetId))
    .filter((item, index, items) => items.findIndex((candidate) => candidate.assetId === item.assetId) === index);
  const assetId = node.assetId && existingAssetIds.has(node.assetId) ? node.assetId : undefined;

  const removedReferenceRefs = (node.referencedAssetIds ?? []).length - referencedAssetIds.length;
  const removedOutputRefs = (node.outputAssetIds ?? []).length - outputAssetIds.length;
  const removedHistoryItems = (node.generationHistory ?? []).length - generationHistory.length;
  const removedDirectRefs = node.assetId && !assetId ? 1 : 0;

  return {
    node: {
      ...node,
      assetId,
      referencedAssetIds: referencedAssetIds.length ? referencedAssetIds : undefined,
      outputAssetIds,
      generationHistory: generationHistory.length ? generationHistory : undefined,
    },
    removedHistoryItems,
    removedInvalidAssetRefs: removedReferenceRefs + removedOutputRefs + removedDirectRefs,
  };
}

function sameNodeAssetRefs(left: CanvasNodeData, right: CanvasNodeData) {
  return left.assetId === right.assetId &&
    JSON.stringify(left.referencedAssetIds ?? []) === JSON.stringify(right.referencedAssetIds ?? []) &&
    JSON.stringify(left.outputAssetIds ?? []) === JSON.stringify(right.outputAssetIds ?? []) &&
    JSON.stringify(left.generationHistory ?? []) === JSON.stringify(right.generationHistory ?? []);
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
  readProjects().forEach((project) => {
    const ids = project.id === currentProjectId
      ? assetIdsFromNodes(cleanedNodes)
      : readWorkflowAssetIds(project.id);
    ids.forEach((assetId) => {
      if (existingAssetIds.has(assetId)) {
        retainedAssetIds.add(assetId);
      }
    });
  });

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
    totalIndexedAssets: indexedAssets.length,
    retainedAssetRefs: retainedAssetIds.size,
  };
}
