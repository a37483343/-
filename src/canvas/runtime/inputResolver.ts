import type { CanvasRunContext, CanvasNodeData } from '../../types';
import { getImageAsset, withImageDimensions, type ImageAssetRecord } from '../../utils/assetRepository';
import {
  collectGeneratorReferenceAssetIds,
  textOutputForGeneratorSource,
} from '../generatorInputSources';
import {
  createCanvasReferenceMentionCandidates,
  resolveMentionedReferenceAssetIds,
  uniqueReferenceMentionAssetIds,
} from '../referenceMentions';
import { PORTS } from '../nodes/ports';
import { compareReferenceInputEdges } from '../referenceInputSlots';

const GENERATOR_INPUT_PORTS = {
  generatorPromptIn: PORTS.generatorPromptIn,
  generatorReferencesIn: PORTS.generatorReferencesIn,
  imageIn: PORTS.imageIn,
  videoIn: PORTS.videoIn,
  audioIn: PORTS.audioIn,
} as const;

export interface CanvasResolvedGeneratorInputs {
  prompt: string;
  promptParts: string[];
  referenceImages: ImageAssetRecord[];
  referenceVideos: ImageAssetRecord[];
  referenceAudios: ImageAssetRecord[];
  connectedReferenceAssetIds: string[];
  selectedReferenceAssetIds: string[];
  effectiveReferenceAssetIds: string[];
}

function sortReferenceImages(
  images: ImageAssetRecord[],
  referenceAssetOrder?: string[],
) {
  if (!referenceAssetOrder?.length) {
    return images;
  }

  const order = new Map(referenceAssetOrder.map((assetId, index) => [assetId, index]));
  return [...images].sort((a, b) => {
    const left = order.get(a.id) ?? Number.MAX_SAFE_INTEGER;
    const right = order.get(b.id) ?? Number.MAX_SAFE_INTEGER;
    return left === right ? 0 : left - right;
  });
}

export function canvasGeneratorPromptMissing(prompt: string) {
  return !prompt.trim();
}

function uniqueAssetIds(assetIds: Array<string | undefined>) {
  return Array.from(new Set(assetIds.filter((assetId): assetId is string => Boolean(assetId?.trim()))));
}

export function resolveGeneratorReferenceAssetIds(
  node: CanvasNodeData,
  connectedReferenceAssetIds: string[],
  promptMentionReferenceAssetIds: string[],
) {
  const explicitlySelectedConnectedAssetIds = (node.referencedAssetIds ?? [])
    .filter((assetId, index, assetIds) => (
      assetIds.indexOf(assetId) === index
      && connectedReferenceAssetIds.includes(assetId)
    ));
  const imageSkillSlots = node.generationConfig?.imageSkill?.referenceSlots;
  const directImageSkillAssetIds = imageSkillSlots
    ? uniqueAssetIds([
        imageSkillSlots.product,
        imageSkillSlots.style,
        imageSkillSlots.scene,
        ...(node.referencedAssetIds ?? []),
      ])
    : [];
  const directReferenceAssetIds = directImageSkillAssetIds.length
    ? directImageSkillAssetIds
    : explicitlySelectedConnectedAssetIds.length
      ? explicitlySelectedConnectedAssetIds
      : connectedReferenceAssetIds;

  return uniqueReferenceMentionAssetIds([
    ...directReferenceAssetIds,
    ...promptMentionReferenceAssetIds,
  ]);
}

export function canvasGeneratorPromptError(prompt: string, message: string) {
  return canvasGeneratorPromptMissing(prompt) ? message : undefined;
}

function collectPromptMentionReferenceAssetIds(
  targetNodeId: string,
  nodes: CanvasNodeData[],
  edges: CanvasRunContext['edges'],
) {
  const nodeById = new Map(nodes.map((item) => [item.id, item]));
  const candidates = createCanvasReferenceMentionCandidates(nodes);
  return uniqueReferenceMentionAssetIds(edges
    .filter((edge) => edge.toNodeId === targetNodeId && edge.toPortId === PORTS.generatorPromptIn)
    .flatMap((edge) => {
      const source = nodeById.get(edge.fromNodeId);
      if (!source) {
        return [];
      }
      return [
        ...(source.referencedAssetIds ?? []),
        ...resolveMentionedReferenceAssetIds(textOutputForGeneratorSource(source), candidates),
      ];
    }));
}

export async function resolveCanvasGeneratorInputs(
  node: CanvasNodeData,
  context: CanvasRunContext,
): Promise<CanvasResolvedGeneratorInputs> {
  const promptParts = [node.prompt?.trim()].filter(Boolean) as string[];
  const referenceImages: ImageAssetRecord[] = [];
  const referenceVideos: ImageAssetRecord[] = [];
  const referenceAudios: ImageAssetRecord[] = [];
  const incomingEdges = context.edges
    .filter((edge) => edge.toNodeId === node.id)
    .sort((left, right) => {
      const leftIsReference = left.toPortId === PORTS.generatorReferencesIn;
      const rightIsReference = right.toPortId === PORTS.generatorReferencesIn;
      if (leftIsReference && rightIsReference) {
        return compareReferenceInputEdges(left, right);
      }
      return 0;
    });

  for (const edge of incomingEdges) {
    const source = context.nodes.find((item) => item.id === edge.fromNodeId);
    if (!source) {
      continue;
    }

    const sourceText = textOutputForGeneratorSource(source);
      if (edge.toPortId === PORTS.generatorPromptIn && sourceText) {
      promptParts.push(`${source.title}: ${sourceText}`);
    }
  }

  const connectedReferenceAssetIds = collectGeneratorReferenceAssetIds(
    node.id,
    context.nodes,
    context.edges,
    GENERATOR_INPUT_PORTS,
  );
  const promptMentionReferenceAssetIds = collectPromptMentionReferenceAssetIds(
    node.id,
    context.nodes,
    context.edges,
  );

  const selectedReferenceAssetIds = (node.referencedAssetIds ?? [])
    .filter((assetId, index, assetIds) => (
      assetIds.indexOf(assetId) === index &&
      connectedReferenceAssetIds.includes(assetId)
    ));
  const effectiveReferenceAssetIds = resolveGeneratorReferenceAssetIds(
    node,
    connectedReferenceAssetIds,
    promptMentionReferenceAssetIds,
  );

  for (const assetId of effectiveReferenceAssetIds) {
    const asset = await getImageAsset(assetId);
    if (asset?.mimeType?.startsWith('image/')) {
      referenceImages.push(asset.width && asset.height ? asset : await withImageDimensions(asset));
    } else if (asset?.mimeType?.startsWith('video/')) {
      referenceVideos.push(asset);
    } else if (asset?.mimeType?.startsWith('audio/')) {
      referenceAudios.push(asset);
    }
  }

  return {
    prompt: promptParts.join('\n\n'),
    promptParts,
    referenceImages: sortReferenceImages(referenceImages, node.generationConfig?.referenceAssetOrder),
    referenceVideos,
    referenceAudios,
    connectedReferenceAssetIds,
    selectedReferenceAssetIds,
    effectiveReferenceAssetIds,
  };
}
