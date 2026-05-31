import { memo, useCallback, type PointerEvent } from 'react';
import type { ProviderConfig } from '../../services/llm';
import type { KnowledgeVectorIndexStatus } from '../../knowledge-base/knowledgeVectorSearch';
import type { CodexImageWorkflowResult } from '../codexImageWorkflow';
import type { CanvasEdgeHandle, CanvasImagePreviewSourceState, CanvasNodeData, ImageProviderConfig } from '../../types';
import { useCanvasDataStore } from '../../stores/canvasDataStore';
import { useCanvasInteractionStore } from '../../stores/canvasInteractionStore';
import { MemoCanvasNode } from '../../components/canvas/CanvasNodeCard';
import { useCanvasRenderDiagnostics } from '../hooks/useCanvasRenderDiagnostics';
import type { ReferenceInputSlot } from '../referenceInputSlots';
import type { GeneratorTextInputSource } from '../generatorInputSources';

type ResizeHandle = 'right' | 'bottom' | 'corner';

interface NodeLayerProps {
  nodeIds: string[];
  textProviders: ProviderConfig[];
  imageProviders: ImageProviderConfig[];
  activeImageProviderId?: string;
  knowledgeRecordCount: number;
  knowledgeVectorStatus?: KnowledgeVectorIndexStatus;
  inputSummaryByNodeId: Map<string, { images: number; texts: number }>;
  inputTextSourcesByNodeId: Map<string, GeneratorTextInputSource[]>;
  inputReferenceAssetIdsByNodeId: Map<string, string[]>;
  inputPreviewAssetIdsByNodeId: Map<string, string[]>;
  inputPreviewSourceStateByNodeId: Map<string, CanvasImagePreviewSourceState>;
  inputReferenceSlotsByNodeId: Map<string, ReferenceInputSlot[]>;
  isModelCallNode: (node: CanvasNodeData) => boolean;
  registerNodeElement: (nodeId: string, element: HTMLDivElement | null) => void;
  onPointerDown: (event: PointerEvent<HTMLDivElement>, nodeId: string) => void;
  onSelect: (id: string, additive: boolean) => void;
  onDelete: (id: string) => void;
  onPatch: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
  onGenerate: (node: CanvasNodeData) => void;
  onCreateCodexImageWorkflow?: (content: string) => Promise<CodexImageWorkflowResult>;
  onRerunMetaInstructionBranches?: (node: CanvasNodeData, branchIds?: string[]) => void;
  onOpenImagePreview: (assetId: string, title: string) => void;
  onDownloadImage: (assetId: string, title: string) => void;
  onConnectStart: (event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: CanvasEdgeHandle) => void;
  onResizeStart: (event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: ResizeHandle) => void;
  onClearReferenceInputs?: (nodeId: string) => number;
  onReorderReferenceInputSlots?: (nodeId: string, edgeIds: string[]) => void;
}

interface NodeFrameProps extends Omit<NodeLayerProps, 'nodeIds' | 'inputSummaryByNodeId' | 'inputTextSourcesByNodeId' | 'inputReferenceAssetIdsByNodeId' | 'inputPreviewAssetIdsByNodeId' | 'inputPreviewSourceStateByNodeId' | 'inputReferenceSlotsByNodeId'> {
  nodeId: string;
  inputSummary?: { images: number; texts: number };
  inputTextSources?: GeneratorTextInputSource[];
  referenceAssetIds?: string[];
  previewAssetIds?: string[];
  previewSourceState?: CanvasImagePreviewSourceState;
  referenceInputSlots?: ReferenceInputSlot[];
}

const NodeFrame = memo(function NodeFrame({
  nodeId,
  textProviders,
  imageProviders,
  activeImageProviderId,
  knowledgeRecordCount,
  knowledgeVectorStatus,
  inputSummary,
  inputTextSources,
  referenceAssetIds,
  previewAssetIds,
  previewSourceState,
  referenceInputSlots,
  isModelCallNode,
  registerNodeElement,
  onPointerDown,
  onSelect,
  onDelete,
  onPatch,
  onGenerate,
  onCreateCodexImageWorkflow,
  onRerunMetaInstructionBranches,
  onOpenImagePreview,
  onDownloadImage,
  onConnectStart,
  onResizeStart,
  onClearReferenceInputs,
  onReorderReferenceInputSlots,
}: NodeFrameProps) {
  const node = useCanvasDataStore((state) => state.nodesById[nodeId]);
  const selected = useCanvasInteractionStore((state) => state.selectedNodeIds.includes(nodeId));
  useCanvasRenderDiagnostics('NodeFrame', {
    nodeId,
    nodeType: node?.type,
    selected,
  });
  const setNodeElement = useCallback((element: HTMLDivElement | null) => {
    registerNodeElement(nodeId, element);
  }, [nodeId, registerNodeElement]);

  if (!node) {
    return null;
  }

  const modelCall = isModelCallNode(node);
  const supportsNodeInputs = modelCall || node.type === 'agent';

  return (
    <div
      ref={setNodeElement}
      className={`node-position ${selected ? 'is-selected' : ''}`}
      data-node-id={node.id}
      style={{ transform: `translate3d(${node.position.x}px, ${node.position.y}px, 0)` }}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <MemoCanvasNode
        node={node}
        textProviders={textProviders}
        imageProviders={imageProviders}
        activeImageProviderId={activeImageProviderId}
        knowledgeRecordCount={knowledgeRecordCount}
        knowledgeVectorStatus={knowledgeVectorStatus}
        selected={selected}
        isDragging={false}
        isConnectTarget={false}
        inputSummary={supportsNodeInputs ? inputSummary : undefined}
        inputTextSources={supportsNodeInputs ? inputTextSources : undefined}
        referenceAssetIds={supportsNodeInputs ? referenceAssetIds : undefined}
        inputPreviewAssetIds={node.type === 'image' ? previewAssetIds : undefined}
        inputPreviewSourceState={node.type === 'image' ? previewSourceState : undefined}
        referenceInputSlots={modelCall ? referenceInputSlots : undefined}
        onPointerDown={onPointerDown}
        onSelect={onSelect}
        onDelete={onDelete}
        onPatch={onPatch}
        onGenerate={onGenerate}
        onCreateCodexImageWorkflow={onCreateCodexImageWorkflow}
        onRerunMetaInstructionBranches={onRerunMetaInstructionBranches}
        onOpenImagePreview={onOpenImagePreview}
        onDownloadImage={onDownloadImage}
        onConnectStart={onConnectStart}
        onResizeStart={onResizeStart}
        onClearReferenceInputs={onClearReferenceInputs}
        onReorderReferenceInputSlots={onReorderReferenceInputSlots}
      />
    </div>
  );
});

export const NodeLayer = memo(function NodeLayer({
  nodeIds,
  inputSummaryByNodeId,
  inputTextSourcesByNodeId,
  inputReferenceAssetIdsByNodeId,
  inputPreviewAssetIdsByNodeId,
  inputPreviewSourceStateByNodeId,
  inputReferenceSlotsByNodeId,
  ...nodeFrameProps
}: NodeLayerProps) {
  useCanvasRenderDiagnostics('NodeLayer', { nodeCount: nodeIds.length });

  return (
    <>
      {nodeIds.map((nodeId) => (
        <NodeFrame
          key={nodeId}
          nodeId={nodeId}
          {...nodeFrameProps}
          inputSummary={inputSummaryByNodeId.get(nodeId)}
          inputTextSources={inputTextSourcesByNodeId.get(nodeId)}
          referenceAssetIds={inputReferenceAssetIdsByNodeId.get(nodeId)}
          previewAssetIds={inputPreviewAssetIdsByNodeId.get(nodeId)}
          previewSourceState={inputPreviewSourceStateByNodeId.get(nodeId)}
          referenceInputSlots={inputReferenceSlotsByNodeId.get(nodeId)}
        />
      ))}
    </>
  );
});
