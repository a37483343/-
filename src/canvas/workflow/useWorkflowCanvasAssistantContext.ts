import { useEffect, useMemo, useState } from 'react';
import type { AssistantImageAttachment } from '../../assistant/assistantTypes';
import { assistantContextTextForNodes, collectAssistantUpstreamContext } from '../runtime/canvasAssistantContext';
import { PORTS } from '../nodeRegistry';
import { isCodexImageGeneratorNode } from '../features/execution/nodeRunState';
import { assistantContextAssetIdsForNode, uniqueAssetIds } from '../features/assets/nodeAssetIds';
import type { CanvasEdgeData, CanvasNodeData } from '../../types';
import { getImageAsset } from '../../utils/assetRepository';

interface WorkflowCanvasAssistantContextInput {
  selectedNodes: CanvasNodeData[];
  nodes: CanvasNodeData[];
  canvasEdges: CanvasEdgeData[];
}

export function useWorkflowCanvasAssistantContext({
  selectedNodes,
  nodes,
  canvasEdges,
}: WorkflowCanvasAssistantContextInput) {
  const assistantNodeContext = useMemo(() => {
    const upstream = collectAssistantUpstreamContext(selectedNodes, nodes, canvasEdges);
    return {
      text: assistantContextTextForNodes(selectedNodes, nodes, canvasEdges),
      assetIds: upstream.assetIds,
    };
  }, [canvasEdges, nodes, selectedNodes]);

  const [assistantNodeContextImages, setAssistantNodeContextImages] = useState<AssistantImageAttachment[]>([]);
  const assistantContextAssetIdKey = assistantNodeContext.assetIds.join('\n');

  useEffect(() => {
    let cancelled = false;
    const assetIds = assistantContextAssetIdKey ? assistantContextAssetIdKey.split('\n').slice(0, 8) : [];
    if (!assetIds.length) {
      setAssistantNodeContextImages([]);
      return () => {
        cancelled = true;
      };
    }

    void Promise.all(assetIds.map((assetId) => getImageAsset(assetId)))
      .then((assets) => {
        if (cancelled) {
          return;
        }
        setAssistantNodeContextImages(
          assets.flatMap((asset): AssistantImageAttachment[] => {
            if (!asset) {
              return [];
            }
            const previewDataUrl = asset.previewDataUrl ?? asset.thumbnailDataUrl;
            return [{
              id: asset.id,
              assetId: asset.id,
              name: asset.name,
              mimeType: asset.mimeType,
              dataUrl: asset.dataUrl,
              previewDataUrl,
              previewMimeType: previewDataUrl ? (asset.thumbnailMimeType ?? 'image/webp') : undefined,
            }];
          }),
        );
      })
      .catch(() => {
        if (!cancelled) {
          setAssistantNodeContextImages([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [assistantContextAssetIdKey]);

  const codexGeneratedImageAssetIds = useMemo(() => {
    const codexNodeIds = new Set(nodes.filter(isCodexImageGeneratorNode).map((node) => node.id));
    const linkedPreviewNodeIds = new Set<string>();
    canvasEdges.forEach((edge) => {
      if (
        codexNodeIds.has(edge.fromNodeId) &&
        (edge.toPortId === PORTS.imageIn || edge.type === 'result')
      ) {
        linkedPreviewNodeIds.add(edge.toNodeId);
      }
    });
    return uniqueAssetIds(nodes.filter((node) => (
      codexNodeIds.has(node.id) || linkedPreviewNodeIds.has(node.id)
    )).flatMap(assistantContextAssetIdsForNode));
  }, [canvasEdges, nodes]);

  return {
    selectedNodeContextText: assistantNodeContext.text,
    selectedNodeContextImages: assistantNodeContextImages,
    codexGeneratedImageAssetIds,
  };
}
