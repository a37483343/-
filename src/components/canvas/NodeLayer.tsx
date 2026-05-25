import { memo, useMemo, type PointerEvent } from 'react';
import type { ProviderConfig } from '../../services/llm';
import type { KnowledgeVectorIndexStatus } from '../../knowledge-base/knowledgeVectorSearch';
import type { CanvasEdgeHandle, CanvasNodeData, ImageProviderConfig } from '../../types';
import { MemoCanvasNode } from './CanvasNodeCard';

type ResizeHandle = 'right' | 'bottom' | 'corner';

interface NodeLayerProps {
  nodes: CanvasNodeData[];
  selectedNodeIds: string[];
  textProviders: ProviderConfig[];
  imageProviders: ImageProviderConfig[];
  knowledgeRecordCount: number;
  knowledgeVectorStatus?: KnowledgeVectorIndexStatus;
  inputSummaryByNodeId: Map<string, { images: number; texts: number }>;
  inputReferenceAssetIdsByNodeId: Map<string, string[]>;
  isModelCallNode: (node: CanvasNodeData) => boolean;
  registerNodeElement: (nodeId: string, element: HTMLDivElement | null) => void;
  onPointerDown: (event: PointerEvent<HTMLDivElement>, nodeId: string) => void;
  onSelect: (id: string, additive: boolean) => void;
  onDelete: (id: string) => void;
  onPatch: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
  onGenerate: (node: CanvasNodeData) => void;
  onOpenImagePreview: (assetId: string, title: string) => void;
  onDownloadImage: (assetId: string, title: string) => void;
  onConnectStart: (event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: CanvasEdgeHandle) => void;
  onResizeStart: (event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: ResizeHandle) => void;
  onClearReferenceInputs?: (nodeId: string) => number;
}

export const NodeLayer = memo(function NodeLayer({
  nodes,
  selectedNodeIds,
  textProviders,
  imageProviders,
  knowledgeRecordCount,
  knowledgeVectorStatus,
  inputSummaryByNodeId,
  inputReferenceAssetIdsByNodeId,
  isModelCallNode,
  registerNodeElement,
  onPointerDown,
  onSelect,
  onDelete,
  onPatch,
  onGenerate,
  onOpenImagePreview,
  onDownloadImage,
  onConnectStart,
  onResizeStart,
  onClearReferenceInputs,
}: NodeLayerProps) {
  const selectedNodeIdSet = useMemo(() => new Set(selectedNodeIds), [selectedNodeIds]);

  return (
    <>
      {nodes.map((node) => {
        const selected = selectedNodeIdSet.has(node.id);
        const modelCall = isModelCallNode(node);

        return (
          <div
            key={node.id}
            ref={(element) => registerNodeElement(node.id, element)}
            className={`node-position ${selected ? 'is-selected' : ''}`}
            data-node-id={node.id}
            style={{ transform: `translate3d(${node.position.x}px, ${node.position.y}px, 0)` }}
          >
            <MemoCanvasNode
              node={node}
              textProviders={textProviders}
              imageProviders={imageProviders}
              knowledgeRecordCount={knowledgeRecordCount}
              knowledgeVectorStatus={knowledgeVectorStatus}
              selected={selected}
              isConnectTarget={false}
              inputSummary={modelCall ? inputSummaryByNodeId.get(node.id) : undefined}
              referenceAssetIds={modelCall ? inputReferenceAssetIdsByNodeId.get(node.id) : undefined}
              onPointerDown={onPointerDown}
              onSelect={onSelect}
              onDelete={onDelete}
              onPatch={onPatch}
              onGenerate={onGenerate}
              onOpenImagePreview={onOpenImagePreview}
              onDownloadImage={onDownloadImage}
              onConnectStart={onConnectStart}
              onResizeStart={onResizeStart}
              onClearReferenceInputs={onClearReferenceInputs}
            />
          </div>
        );
      })}
    </>
  );
});
