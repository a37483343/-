import { useWorkflowStore } from '../../../store/workflowStore';
import type { CanvasGenerationHistoryItem, CanvasNodeData } from '../../../types';
import { deleteImageAssets } from '../../../utils/assetRepository';
import { deleteCanvasAssetLibraryMetadata } from '../../../utils/canvasAssetLibrary';
import { collectWorkflowAssetIds } from '../../../utils/canvasProjectPackage';
import { readImageOperationsHistory } from '../../../utils/imageOperationsHistoryStorage';
import { canvasProjectRepository } from '../../../utils/projectRepository';

const STUDIO_ASSET_STORAGE_PREFIXES = [
  'dark-ai-studio-image-results-v1:',
  'dark-ai-studio-reference-images-v1:',
];

function uniqueStrings(values: Array<string | undefined>) {
  return Array.from(new Set(values.filter(Boolean) as string[]));
}

function imageSkillConfigAssetIds(node: CanvasNodeData) {
  const config = node.generationConfig?.imageSkill;
  if (!config) return [];
  const collectDraft = (draft: typeof config): string[] => uniqueStrings([
    ...Object.values(draft.referenceSlots ?? {}),
    ...(draft.conversation?.messages ?? []).flatMap((message) => message.assetIds ?? []),
    ...(draft.promptVariants ?? []).flatMap((variant) => [
      ...(variant.referenceAssetIds ?? []),
      ...(variant.generationAssetIds ?? []),
    ]),
  ]);
  return uniqueStrings([
    ...collectDraft(config),
    ...(config.productBatches ?? []).flatMap((batch) => [
      batch.productAssetId,
      ...batch.referenceAssetIds,
      ...collectDraft(batch.draft as typeof config),
    ]),
  ]);
}

function workflowAssetIds(canvasNodes: CanvasNodeData[]) {
  return uniqueStrings([
    ...collectWorkflowAssetIds({ canvasNodes }),
    ...canvasNodes.flatMap(imageSkillConfigAssetIds),
  ]);
}

function assetIdsFromStudioStorage() {
  if (typeof window === 'undefined') return [];
  try {
    const keys = Array.from({ length: window.localStorage.length }, (_, index) => window.localStorage.key(index))
      .filter((key): key is string => Boolean(
        key && STUDIO_ASSET_STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix)),
      ));
    return uniqueStrings(keys.flatMap((key) => {
      try {
        const records = JSON.parse(window.localStorage.getItem(key) ?? '[]') as Array<{ assetId?: string }>;
        return Array.isArray(records) ? records.map((record) => record.assetId) : [];
      } catch {
        return [];
      }
    }));
  } catch {
    return [];
  }
}

function assetIdsFromStoredWorkflow(projectId: string) {
  const raw = canvasProjectRepository.readProjectWorkflowRaw(projectId);
  if (!raw) return [];
  try {
    const workflow = JSON.parse(raw) as { canvasNodes?: CanvasNodeData[] };
    return workflowAssetIds(workflow.canvasNodes ?? []);
  } catch {
    return undefined;
  }
}

export interface ImageOperationAssetReleaseResult {
  releasedAssetCount: number;
  retainedElsewhereCount: number;
}

/**
 * Result files may be shared by nodes, product batches, archives and
 * archived operation histories. A failed reference scan keeps the binary intact.
 */
export async function releaseImageOperationResultAssets({
  nextNode,
  nextHistory,
  candidateAssetIds,
}: {
  nextNode: CanvasNodeData;
  nextHistory: CanvasGenerationHistoryItem[];
  candidateAssetIds: string[];
}): Promise<ImageOperationAssetReleaseResult> {
  const candidates = uniqueStrings(candidateAssetIds);
  if (!candidates.length) return { releasedAssetCount: 0, retainedElsewhereCount: 0 };

  const workflowState = useWorkflowStore.getState();
  const projectId = workflowState.currentProjectId;
  if (!projectId) {
    return { releasedAssetCount: 0, retainedElsewhereCount: candidates.length };
  }
  const projects = canvasProjectRepository.readProjects();
  const currentNodes = workflowState.canvasNodes.map((node) => (
    node.id === nextNode.id ? nextNode : node
  ));
  const retainedAssetIds = new Set<string>();

  for (const project of projects) {
    const assetIds = project.id === projectId
      ? workflowAssetIds(currentNodes)
      : assetIdsFromStoredWorkflow(project.id);
    if (!assetIds) {
      return { releasedAssetCount: 0, retainedElsewhereCount: candidates.length };
    }
    assetIds.forEach((assetId) => retainedAssetIds.add(assetId));
  }

  try {
    const archivedHistories = await Promise.all(projects.map(async (project) => ({
        history: project.id === projectId
          ? nextHistory
          : await readImageOperationsHistory(project.id),
      })));
    archivedHistories.flatMap(({ history }) => history.map((item) => item.assetId))
      .forEach((assetId) => retainedAssetIds.add(assetId));
  } catch {
    return { releasedAssetCount: 0, retainedElsewhereCount: candidates.length };
  }

  assetIdsFromStudioStorage().forEach((assetId) => retainedAssetIds.add(assetId));
  const releasableAssetIds = candidates.filter((assetId) => !retainedAssetIds.has(assetId));
  await deleteImageAssets(releasableAssetIds);
  releasableAssetIds.forEach(deleteCanvasAssetLibraryMetadata);

  return {
    releasedAssetCount: releasableAssetIds.length,
    retainedElsewhereCount: candidates.length - releasableAssetIds.length,
  };
}
