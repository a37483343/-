import { assistantContextAssetIdsForNode } from '../features/assets/nodeAssetIds';
import type { CanvasEdgeData, CanvasNodeData } from '../../types';

export function textForAssistantNode(node?: CanvasNodeData) {
  return node?.textOutput?.trim() || node?.prompt?.trim() || '';
}

export function collectAssistantUpstreamContext(
  selectedNodes: CanvasNodeData[],
  allNodes: CanvasNodeData[],
  edges: CanvasEdgeData[],
) {
  const nodeById = new Map(allNodes.map((node) => [node.id, node]));
  const incomingByNodeId = new Map<string, CanvasEdgeData[]>();
  edges.forEach((edge) => {
    const incoming = incomingByNodeId.get(edge.toNodeId) ?? [];
    incoming.push(edge);
    incomingByNodeId.set(edge.toNodeId, incoming);
  });

  const assetIds: string[] = [];
  const textSources: Array<{ nodeId: string; title: string; content: string }> = [];
  const seenAssetIds = new Set<string>();
  const seenTextNodeIds = new Set<string>();
  const visitedNodeIds = new Set<string>();

  function addAssetIds(ids: Array<string | undefined>) {
    ids.filter(Boolean).forEach((assetId) => {
      if (!assetId || seenAssetIds.has(assetId)) {
        return;
      }
      seenAssetIds.add(assetId);
      assetIds.push(assetId);
    });
  }

  function addTextSource(node: CanvasNodeData) {
    const content = textForAssistantNode(node);
    if (!content || seenTextNodeIds.has(node.id) || node.type === 'image' || node.type === 'result') {
      return;
    }
    seenTextNodeIds.add(node.id);
    textSources.push({
      nodeId: node.id,
      title: node.title.trim() || '上游文本',
      content,
    });
  }

  function visitUpstream(nodeId: string) {
    if (visitedNodeIds.has(nodeId)) {
      return;
    }
    visitedNodeIds.add(nodeId);

    (incomingByNodeId.get(nodeId) ?? []).forEach((edge) => {
      const source = nodeById.get(edge.fromNodeId);
      if (!source) {
        return;
      }
      addTextSource(source);
      addAssetIds(assistantContextAssetIdsForNode(source));
      visitUpstream(source.id);
    });
  }

  selectedNodes.forEach((node) => {
    addAssetIds(assistantContextAssetIdsForNode(node));
    visitUpstream(node.id);
  });

  return { assetIds, textSources };
}

const ASSISTANT_SELECTED_NODE_TEXT_LIMIT = 12000;
const ASSISTANT_SELECTED_NODE_OUTPUT_LIMIT = 6000;
const ASSISTANT_UPSTREAM_TEXT_LIMIT = 2200;
const ASSISTANT_CONTEXT_TOTAL_LIMIT = 36000;

export function truncateAssistantContextText(value: string, limit: number) {
  const clean = value.trim();
  if (clean.length <= limit) {
    return clean;
  }
  return `${clean.slice(0, limit)}\n\n[内容较长，已截取前 ${limit} 字。]`;
}

export function compactCodexWorkflowFailure(value: string, limit = 220) {
  const clean = value.replace(/\s+/g, ' ').trim();
  if (clean.length <= limit) {
    return clean;
  }
  return `${clean.slice(0, limit - 1)}…`;
}

export function assistantContextTextForNodes(
  selectedNodes: CanvasNodeData[],
  allNodes: CanvasNodeData[],
  edges: CanvasEdgeData[],
) {
  if (!selectedNodes.length) {
    return '';
  }

  const upstream = collectAssistantUpstreamContext(selectedNodes, allNodes, edges);
  const nodeBlocks = selectedNodes.slice(0, 4).map((node, index) => {
    const config = node.generationConfig;
    const lines = [
      `${index + 1}. ${node.title} (${node.type})`,
      config ? `节点配置：模式=${config.mode}，文本/模型=${config.model || '未设置'}，分支/生成数量=${config.count || 1}，图片比例=${config.aspectRatio}，图片尺寸=${config.imageSize}` : '',
      node.prompt?.trim() ? `节点内置或当前 Prompt：\n${truncateAssistantContextText(node.prompt, ASSISTANT_SELECTED_NODE_TEXT_LIMIT)}` : '',
      node.textOutput?.trim() ? `节点已有输出：\n${truncateAssistantContextText(node.textOutput, ASSISTANT_SELECTED_NODE_OUTPUT_LIMIT)}` : '',
    ].filter(Boolean);
    return lines.join('\n');
  });

  const upstreamTextBlocks = upstream.textSources.slice(0, 8).map((source, index) => (
    `${index + 1}. ${source.title} (${source.nodeId})\n${truncateAssistantContextText(source.content, ASSISTANT_UPSTREAM_TEXT_LIMIT)}`
  ));

  return truncateAssistantContextText([
    '请把以下内容作为本次 AI 助手任务的主要上下文。若选中节点包含内置 Prompt 或模板，优先按该模板执行。',
    '',
    '当前选中节点完整信息：',
    ...nodeBlocks,
    upstreamTextBlocks.length ? '\n上游文本输入：' : '',
    ...upstreamTextBlocks,
    upstream.assetIds.length ? `\n选中或上游图片输入：检测到 ${upstream.assetIds.length} 张图片；发送到支持图片输入的助手时会作为参考图使用。请先识别图片中的产品/主体/包装文字/外观信息，再结合节点内置 Prompt 输出。` : '',
  ].filter(Boolean).join('\n\n'), ASSISTANT_CONTEXT_TOTAL_LIMIT);
}
