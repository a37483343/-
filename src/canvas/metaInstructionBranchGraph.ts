import type {
  CanvasEdgeData,
  CanvasGenerationConfig,
  CanvasNodeData,
  CanvasPoint,
  CanvasRunContext,
} from '../types';
import { OPENAI_IMAGE_DEFAULT_MODEL } from '../services/llm/openaiImageModels';
import { referenceInputHandleForIndex } from './referenceInputSlots';

const TEXT_OUT_PORT = 'text';
const TEXT_IN_PORT = 'sourceText';
const AGENT_OUT_PORT = 'output';
const IMAGE_OUT_PORT = 'image';
const GENERATOR_PROMPT_IN_PORT = 'prompt';
const GENERATOR_REFERENCES_IN_PORT = 'references';

const TEXT_NODE_SIZE = { width: 460, height: 230 };
const IMAGE_NODE_MAX_WIDTH = 560;
const IMAGE_NODE_MIN_HEIGHT = 180;
const TEXT_COLUMN_GAP = 96;
const IMAGE_COLUMN_GAP = 96;
const ROW_GAP = 36;

export interface MetaInstructionBranch {
  title: string;
  prompt: string;
  rationale?: string;
}

export interface MetaInstructionBranchGraphResult {
  textNodeIds: string[];
  generatorNodeIds: string[];
  edgeIds: string[];
}

export interface CreateMetaInstructionBranchGraphInput {
  sourceNode: CanvasNodeData;
  context: Pick<CanvasRunContext, 'addNodes' | 'addEdges' | 'imageProviders'>;
  branches: MetaInstructionBranch[];
  aspectRatio?: CanvasGenerationConfig['aspectRatio'];
  imageSize?: CanvasGenerationConfig['imageSize'];
  sourceOutputPortId?: string;
  referenceImageNodeIds?: string[];
}

function cleanTitle(value: string | undefined, fallback: string) {
  const title = value?.replace(/\s+/g, ' ').trim();
  return title ? title.slice(0, 54) : fallback;
}

function cleanPrompt(value: string | undefined) {
  return value?.trim() ?? '';
}

function generatorSizeForAspectRatio(ratio: CanvasGenerationConfig['aspectRatio']) {
  const [width = 16, height = 9] = ratio.split(':').map((part) => Number(part) || 1);
  const aspect = width / height;
  return {
    width: IMAGE_NODE_MAX_WIDTH,
    height: Math.max(IMAGE_NODE_MIN_HEIGHT, Math.round(IMAGE_NODE_MAX_WIDTH / aspect)),
  };
}

function branchRowY(sourceNode: CanvasNodeData, branchCount: number, index: number, rowHeight: number) {
  const totalHeight = branchCount * rowHeight + Math.max(0, branchCount - 1) * ROW_GAP;
  return Math.round(sourceNode.position.y + sourceNode.size.height / 2 - totalHeight / 2 + index * (rowHeight + ROW_GAP));
}

function imageGenerationConfig(
  context: Pick<CanvasRunContext, 'imageProviders'>,
  aspectRatio: CanvasGenerationConfig['aspectRatio'],
  imageSize: CanvasGenerationConfig['imageSize'],
): CanvasGenerationConfig {
  const provider = context.imageProviders[0];
  return {
    mode: 'image',
    providerId: provider?.id ?? 'openai-image',
    model: provider?.model ?? OPENAI_IMAGE_DEFAULT_MODEL,
    aspectRatio,
    imageSize,
    count: 1,
    strength: 85,
  };
}

function sourceOutputPortForNode(node: CanvasNodeData, override?: string) {
  if (override) {
    return override;
  }
  return node.type === 'agent' ? AGENT_OUT_PORT : TEXT_OUT_PORT;
}

export function createMetaInstructionBranchGraph({
  sourceNode,
  context,
  branches,
  aspectRatio = sourceNode.generationConfig?.aspectRatio ?? '16:9',
  imageSize = sourceNode.generationConfig?.imageSize ?? '2K',
  sourceOutputPortId,
  referenceImageNodeIds = [],
}: CreateMetaInstructionBranchGraphInput): MetaInstructionBranchGraphResult {
  const cleanBranches = branches
    .map((branch, index) => ({
      title: cleanTitle(branch.title, `方案 ${index + 1}`),
      prompt: cleanPrompt(branch.prompt),
      rationale: branch.rationale?.trim(),
    }))
    .filter((branch) => branch.prompt);

  if (!cleanBranches.length) {
    return { textNodeIds: [], generatorNodeIds: [], edgeIds: [] };
  }

  const sourceOutputPort = sourceOutputPortForNode(sourceNode, sourceOutputPortId);
  const textX = sourceNode.position.x + sourceNode.size.width + TEXT_COLUMN_GAP;
  const imageX = textX + TEXT_NODE_SIZE.width + IMAGE_COLUMN_GAP;
  const generatorSize = generatorSizeForAspectRatio(aspectRatio);
  const rowHeight = Math.max(TEXT_NODE_SIZE.height, generatorSize.height);
  const generationConfig = imageGenerationConfig(context, aspectRatio, imageSize);

  const nodeInputs = cleanBranches.flatMap((branch, index) => {
    const y = branchRowY(sourceNode, cleanBranches.length, index, rowHeight);
    const titlePrefix = `${index + 1}. `;
    const textPosition: CanvasPoint = { x: textX, y };
    const generatorPosition: CanvasPoint = { x: imageX, y };

    return [
      {
        type: 'text' as const,
        position: textPosition,
        patch: {
          title: cleanTitle(`${titlePrefix}${branch.title}`, `提示词 ${index + 1}`),
          prompt: branch.prompt,
          textOutput: branch.prompt,
          size: TEXT_NODE_SIZE,
        } satisfies Partial<CanvasNodeData>,
      },
      {
        type: 'model-call' as const,
        position: generatorPosition,
        patch: {
          title: `图像生成 ${index + 1}`,
          prompt: '',
          size: generatorSize,
          generationConfig,
        } satisfies Partial<CanvasNodeData>,
      },
    ];
  });

  const createdNodes = context.addNodes(nodeInputs);
  const edgeInputs: Array<Omit<CanvasEdgeData, 'id'>> = [];
  const textNodeIds: string[] = [];
  const generatorNodeIds: string[] = [];

  cleanBranches.forEach((_, index) => {
    const textNode = createdNodes[index * 2];
    const generatorNode = createdNodes[index * 2 + 1];
    if (!textNode || !generatorNode) {
      return;
    }

    textNodeIds.push(textNode.id);
    generatorNodeIds.push(generatorNode.id);
    edgeInputs.push({
      fromNodeId: sourceNode.id,
      fromHandle: 'right',
      fromPortId: sourceOutputPort,
      toNodeId: textNode.id,
      toHandle: 'input',
      toPortId: TEXT_IN_PORT,
      type: 'text-result',
    });
    edgeInputs.push({
      fromNodeId: textNode.id,
      fromHandle: 'right',
      fromPortId: TEXT_OUT_PORT,
      toNodeId: generatorNode.id,
      toHandle: 'input',
      toPortId: GENERATOR_PROMPT_IN_PORT,
      type: 'prompt',
    });
    referenceImageNodeIds.forEach((referenceNodeId, referenceIndex) => {
      edgeInputs.push({
        fromNodeId: referenceNodeId,
        fromHandle: 'right',
        fromPortId: IMAGE_OUT_PORT,
        toNodeId: generatorNode.id,
        toHandle: referenceInputHandleForIndex(referenceIndex + 1),
        toPortId: GENERATOR_REFERENCES_IN_PORT,
        type: 'reference',
      });
    });
  });

  const edges = context.addEdges(edgeInputs);
  return {
    textNodeIds,
    generatorNodeIds,
    edgeIds: edges.map((edge) => edge.id),
  };
}
