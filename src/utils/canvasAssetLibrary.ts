import type { Project } from '../types';
import type { PersistedWorkflowState } from '../store/workflow/workflowStoreTypes';
import { collectWorkflowAssetIds } from './canvasProjectPackage';
import { imageAssetRepository, type ImageAssetRecord } from './assetRepository';
import { canvasProjectRepository } from './projectRepository';
import { readStorage, writeStorage } from './storage';

export const CANVAS_ASSET_LIBRARY_META_KEY = 'dark-ai-canvas-asset-library-meta-v1';

export const CANVAS_ASSET_LIBRARY_CATEGORIES = [
  'uncategorized',
  'product',
  'reference',
  'output',
  'brand',
  'background',
  'material',
] as const;

export type CanvasAssetLibraryCategory = typeof CANVAS_ASSET_LIBRARY_CATEGORIES[number];

export const CANVAS_ASSET_LIBRARY_CATEGORY_LABELS: Record<CanvasAssetLibraryCategory, string> = {
  uncategorized: '未分类',
  product: '产品',
  reference: '参考图',
  output: '输出结果',
  brand: '品牌素材',
  background: '背景',
  material: '素材',
};

export interface CanvasAssetLibraryMetadata {
  assetId: string;
  category: CanvasAssetLibraryCategory;
  source?: string;
  note?: string;
  updatedAt: string;
}

export interface CanvasAssetReferenceSummary {
  refCount: number;
  projects: Array<Pick<Project, 'id' | 'name'>>;
}

export interface CanvasAssetLibraryItem {
  asset: ImageAssetRecord;
  metadata: CanvasAssetLibraryMetadata;
  references: CanvasAssetReferenceSummary;
}

type CanvasAssetLibraryMetadataMap = Record<string, CanvasAssetLibraryMetadata>;

function isCanvasAssetLibraryCategory(value: unknown): value is CanvasAssetLibraryCategory {
  return CANVAS_ASSET_LIBRARY_CATEGORIES.includes(value as CanvasAssetLibraryCategory);
}

function normalizeMetadata(assetId: string, value?: Partial<CanvasAssetLibraryMetadata>): CanvasAssetLibraryMetadata {
  return {
    assetId,
    category: isCanvasAssetLibraryCategory(value?.category) ? value.category : 'uncategorized',
    source: typeof value?.source === 'string' ? value.source : undefined,
    note: typeof value?.note === 'string' ? value.note : undefined,
    updatedAt: typeof value?.updatedAt === 'string' ? value.updatedAt : new Date().toISOString(),
  };
}

export function readCanvasAssetLibraryMetadata() {
  const raw = readStorage<Record<string, Partial<CanvasAssetLibraryMetadata>>>(CANVAS_ASSET_LIBRARY_META_KEY, {});
  return Object.fromEntries(
    Object.entries(raw)
      .filter(([assetId]) => assetId.trim())
      .map(([assetId, value]) => [assetId, normalizeMetadata(assetId, value)]),
  ) as CanvasAssetLibraryMetadataMap;
}

function writeCanvasAssetLibraryMetadataMap(metadataById: CanvasAssetLibraryMetadataMap) {
  writeStorage(CANVAS_ASSET_LIBRARY_META_KEY, metadataById);
}

export function updateCanvasAssetLibraryMetadata(
  assetId: string,
  patch: Partial<Pick<CanvasAssetLibraryMetadata, 'category' | 'source' | 'note'>>,
) {
  const metadataById = readCanvasAssetLibraryMetadata();
  const previous = metadataById[assetId];
  const next = normalizeMetadata(assetId, {
    ...previous,
    ...patch,
    updatedAt: new Date().toISOString(),
  });
  metadataById[assetId] = next;
  writeCanvasAssetLibraryMetadataMap(metadataById);
  return next;
}

export function deleteCanvasAssetLibraryMetadata(assetId: string) {
  const metadataById = readCanvasAssetLibraryMetadata();
  delete metadataById[assetId];
  writeCanvasAssetLibraryMetadataMap(metadataById);
}

function readProjectWorkflow(projectId: string) {
  const raw = canvasProjectRepository.readProjectWorkflowRaw(projectId);
  if (!raw) {
    return undefined;
  }
  try {
    return JSON.parse(raw) as Partial<PersistedWorkflowState>;
  } catch {
    return undefined;
  }
}

export function collectCanvasAssetReferences() {
  const referencesByAssetId = new Map<string, CanvasAssetReferenceSummary>();
  canvasProjectRepository.readProjects().forEach((project) => {
    const workflow = readProjectWorkflow(project.id);
    if (!workflow) {
      return;
    }
    collectWorkflowAssetIds(workflow).forEach((assetId) => {
      const previous = referencesByAssetId.get(assetId) ?? { refCount: 0, projects: [] };
      previous.refCount += 1;
      if (!previous.projects.some((item) => item.id === project.id)) {
        previous.projects.push({ id: project.id, name: project.name });
      }
      referencesByAssetId.set(assetId, previous);
    });
  });
  return referencesByAssetId;
}

export async function listCanvasAssetLibraryItems() {
  const [assets, metadataById] = await Promise.all([
    imageAssetRepository.listImageAssets(),
    Promise.resolve(readCanvasAssetLibraryMetadata()),
  ]);
  const referencesByAssetId = collectCanvasAssetReferences();
  return assets
    .map((asset) => ({
      asset,
      metadata: metadataById[asset.id] ?? normalizeMetadata(asset.id),
      references: referencesByAssetId.get(asset.id) ?? { refCount: 0, projects: [] },
    }))
    .sort((left, right) => Date.parse(right.asset.createdAt || '') - Date.parse(left.asset.createdAt || ''));
}

export async function deleteCanvasAssetLibraryAsset(assetId: string) {
  const references = collectCanvasAssetReferences().get(assetId);
  if (references?.refCount) {
    throw new Error('该图片仍被项目引用，不能直接删除。');
  }
  await imageAssetRepository.deleteImageAsset(assetId);
  deleteCanvasAssetLibraryMetadata(assetId);
}
