import type { CanvasEdgeData, CanvasNodeData } from '../types';

export interface GeneratorTextInputSource {
  edgeId: string;
  nodeId: string;
  title: string;
  content: string;
}

export interface GeneratorInputPortIds {
  generatorPromptIn: string;
  generatorReferencesIn: string;
  imageIn: string;
}

export function textOutputForGeneratorSource(node?: CanvasNodeData) {
  return node?.textOutput?.trim() || node?.prompt?.trim() || '';
}

export function previewAssetIdsForGeneratorSource(node?: CanvasNodeData) {
  if (!node) {
    return [];
  }
  return Array.from(new Set([
    node.assetId,
    ...(node.outputAssetIds ?? []),
  ].filter(Boolean) as string[]));
}

export function createGeneratorTextInputSource(edgeId: string, node: CanvasNodeData): GeneratorTextInputSource {
  return {
    edgeId,
    nodeId: node.id,
    title: node.title.trim() || '文字节点',
    content: textOutputForGeneratorSource(node),
  };
}

export function compactGeneratorTextInput(value: string, maxLength = 96) {
  const clean = value.replace(/\s+/g, ' ').trim();
  if (!clean) {
    return '暂无文字内容';
  }
  return clean.length > maxLength ? `${clean.slice(0, maxLength)}...` : clean;
}

export function collectGeneratorReferenceAssetIds(
  targetNodeId: string,
  nodes: CanvasNodeData[],
  edges: CanvasEdgeData[],
  ports: GeneratorInputPortIds,
) {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const assetIds: string[] = [];

  function addAssetIds(nextAssetIds: string[]) {
    nextAssetIds.forEach((assetId) => {
      if (!assetIds.includes(assetId)) {
        assetIds.push(assetId);
      }
    });
  }

  // Reference collection is intentionally direct: A -> B -> C gives C only B.
  edges.forEach((edge) => {
    if (edge.toNodeId !== targetNodeId) {
      return;
    }
    if (edge.toPortId !== ports.generatorReferencesIn && edge.toPortId !== ports.generatorPromptIn) {
      return;
    }
    addAssetIds(previewAssetIdsForGeneratorSource(nodeById.get(edge.fromNodeId)));
  });

  return assetIds;
}
