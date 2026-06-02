import type { CanvasNodeData, CanvasNodeType, CanvasPoint } from '../types';
import { ensureImageAssetPreview, type ImageAssetRecord } from '../utils/assetRepository';
import {
  IMPORTED_IMAGE_NODE_SIZE_CONSTRAINTS,
  imagePreviewNodeSizeForAsset,
} from './imageNodeSizing';

interface CanvasCommandDeps {
  addNode: (type: CanvasNodeType, position: CanvasPoint, patch?: Partial<CanvasNodeData>) => CanvasNodeData;
  updateNode: (id: string, patch: Partial<CanvasNodeData>) => void;
  saveImageAsset: (asset: ImageAssetRecord) => Promise<void>;
}

function imagePreviewNodeSize(asset: ImageAssetRecord) {
  return imagePreviewNodeSizeForAsset(asset, IMPORTED_IMAGE_NODE_SIZE_CONSTRAINTS);
}

export async function createImageNodeFromAsset({
  asset,
  position,
  deps,
  titleFallback = '图片预览',
  prompt = '',
}: {
  asset: ImageAssetRecord;
  position: CanvasPoint;
  deps: Pick<CanvasCommandDeps, 'addNode' | 'saveImageAsset'>;
  titleFallback?: string;
  prompt?: string;
}) {
  const assetWithPreview = await ensureImageAssetPreview(asset);
  await deps.saveImageAsset(assetWithPreview);
  return deps.addNode('image', position, {
    title: assetWithPreview.name.replace(/\.[^.]+$/, '') || titleFallback,
    prompt,
    assetId: assetWithPreview.id,
    size: imagePreviewNodeSize(assetWithPreview),
  });
}

export function appendPromptToNodes({
  nodes,
  nodeIds,
  instruction,
  updateNode,
}: {
  nodes: CanvasNodeData[];
  nodeIds: string[];
  instruction: string;
  updateNode: CanvasCommandDeps['updateNode'];
}) {
  const cleanInstruction = instruction.trim();
  if (!cleanInstruction || !nodeIds.length) {
    return 0;
  }

  const selectedIdSet = new Set(nodeIds);
  let updated = 0;
  nodes.forEach((node) => {
    if (!selectedIdSet.has(node.id)) {
      return;
    }
    const targetField = node.type === 'text' ? 'textOutput' : 'prompt';
    const currentContent = (targetField === 'textOutput' ? node.textOutput : node.prompt)?.trim() ?? '';
    if (currentContent.includes(cleanInstruction)) {
      return;
    }
    const nextContent = currentContent ? `${currentContent}\n\n${cleanInstruction}` : cleanInstruction;
    updateNode(node.id, targetField === 'textOutput' ? { textOutput: nextContent } : { prompt: nextContent });
    updated += 1;
  });
  return updated;
}

