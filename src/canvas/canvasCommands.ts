import type { CanvasNodeData, CanvasNodeType, CanvasPoint } from '../types';
import type { ImageAssetRecord } from '../utils/imageAssets';

interface CanvasCommandDeps {
  addNode: (type: CanvasNodeType, position: CanvasPoint, patch?: Partial<CanvasNodeData>) => CanvasNodeData;
  updateNode: (id: string, patch: Partial<CanvasNodeData>) => void;
  saveImageAsset: (asset: ImageAssetRecord) => Promise<void>;
}

const IMAGE_PREVIEW_MIN_WIDTH = 260;
const IMAGE_PREVIEW_MIN_HEIGHT = 180;
const IMAGE_PREVIEW_MAX_WIDTH = 900;
const IMAGE_PREVIEW_MAX_HEIGHT = 720;

function imagePreviewNodeSize(asset: ImageAssetRecord) {
  const width = Number(asset.width) || 560;
  const height = Number(asset.height) || 315;
  const scale = Math.min(IMAGE_PREVIEW_MAX_WIDTH / width, IMAGE_PREVIEW_MAX_HEIGHT / height, 1);

  return {
    width: Math.max(IMAGE_PREVIEW_MIN_WIDTH, Math.round(width * scale)),
    height: Math.max(IMAGE_PREVIEW_MIN_HEIGHT, Math.round(height * scale)),
  };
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
  await deps.saveImageAsset(asset);
  return deps.addNode('image', position, {
    title: asset.name.replace(/\.[^.]+$/, '') || titleFallback,
    prompt,
    assetId: asset.id,
    size: imagePreviewNodeSize(asset),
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
    const currentPrompt = node.prompt?.trim() ?? '';
    if (currentPrompt.includes(cleanInstruction)) {
      return;
    }
    updateNode(node.id, {
      prompt: currentPrompt ? `${currentPrompt}\n\n${cleanInstruction}` : cleanInstruction,
    });
    updated += 1;
  });
  return updated;
}

export function createTextNodeFromAssistantOutput({
  content,
  position,
  deps,
  title = 'AI 助手输出',
}: {
  content: string;
  position: CanvasPoint;
  deps: Pick<CanvasCommandDeps, 'addNode'>;
  title?: string;
}) {
  return deps.addNode('text', position, {
    title,
    prompt: content,
    textOutput: content,
    size: { width: 420, height: 240 },
  });
}
