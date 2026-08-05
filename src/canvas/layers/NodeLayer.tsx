import { Component, memo, useCallback, useRef, type CSSProperties, type ErrorInfo, type PointerEvent, type ReactNode } from 'react';
import type { ProviderConfig } from '../../services/llm';
import type { KnowledgeVectorIndexStatus } from '../runtime';
import type { CodexImageWorkflowResult } from '../codexImageWorkflow';
import type {
  CanvasEdgeHandle,
  CanvasGenerationHistoryItem,
  CanvasImagePreviewSourceState,
  CanvasNodeData,
  ImageProviderConfig,
  VideoProviderConfig,
} from '../../types';
import {
  selectCanvasNodeById,
  selectCanvasNodeRenderSnapshotById,
  useCanvasDataStore,
} from '../../stores/canvasDataStore';
import { selectCanvasNodeDragging, useCanvasDragStore } from '../../stores/canvasDragStore';
import {
  selectCanvasNodeSelected,
  useCanvasInteractionStore,
} from '../../stores/canvasInteractionStore';
import { MemoCanvasNode } from '../../components/canvas/CanvasNodeCard';
import { CompactImageSurfaceCard } from '../../components/canvas/nodes/image-preview/CompactImageSurfaceCard';
import { CompactGeneratorConfigCard } from '../../components/canvas/nodes/generator/CompactGeneratorConfigCard';
import { CompactPromptCard } from '../../components/canvas/nodes/prompt/CompactPromptCard';
import type { ImagePreviewToolbarActiveTool } from '../../components/canvas/nodes/image-preview/ImagePreviewNodeToolbar';
import type { ImageGridSplitSpec } from '../features/image-preview/imageGridSplit';
import { CanvasNodeHeader, NodeConnectionHandles } from '../../components/canvas/nodes/shared';
import { canvasNodeTypeMeta, canvasStatusLabel } from '../../components/canvas/nodes/shared/canvasNodeCardMeta';
import { useCanvasRenderDiagnostics } from '../hooks/useCanvasRenderDiagnostics';
import { isCompactGeneratorConfigPresentation } from '../render/canvasNodeGeometry';
import { recordCanvasDiagnosticEvent } from '../../utils/canvasPerf';
import type { ReferenceInputSlot } from '../referenceInputSlots';
import type { GeneratorTextInputSource } from '../generatorInputSources';
import type { CanvasReferenceMentionCandidate } from '../referenceMentions';
import { canvasStatusClass } from '../render/canvasNodeStatus';
import type { CanvasNodeRenderSnapshot } from '../render/canvasNodeRenderSnapshot';

type ResizeHandle = 'right' | 'bottom' | 'corner';
type ActiveImageTool = { nodeId: string; mode: ImagePreviewToolbarActiveTool };

interface NodeLayerProps {
  nodeIds: string[];
  textProviders: ProviderConfig[];
  imageProviders: ImageProviderConfig[];
  activeImageProviderId?: string;
  videoProviders?: VideoProviderConfig[];
  activeVideoProviderId?: string;
  annotationFocusNodeId?: string;
  activeImageTool?: ActiveImageTool;
  knowledgeRecordCount: number;
  knowledgeVectorStatus?: KnowledgeVectorIndexStatus;
  inputSummaryByNodeId: Map<string, { images: number; texts: number }>;
  inputTextSourcesByNodeId: Map<string, GeneratorTextInputSource[]>;
  inputReferenceAssetIdsByNodeId: Map<string, string[]>;
  referenceMentionCandidates: CanvasReferenceMentionCandidate[];
  inputPreviewAssetIdsByNodeId: Map<string, string[]>;
  inputPreviewSourceStateByNodeId: Map<string, CanvasImagePreviewSourceState>;
  inputReferenceSlotsByNodeId: Map<string, ReferenceInputSlot[]>;
  resultReviewNodeId?: string;
  isModelCallNode: (node: CanvasNodeData) => boolean;
  registerNodeElement: (nodeId: string, element: HTMLDivElement | null) => void;
  onPointerDown: (event: PointerEvent<HTMLDivElement>, nodeId: string) => void;
  onSelect: (id: string, additive: boolean) => void;
  onDelete: (id: string) => void;
  onPatch: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
  onGenerate: (node: CanvasNodeData) => void;
  onFocusNode?: (node: CanvasNodeData) => void;
  onCreateCodexImageWorkflow?: (content: string) => Promise<CodexImageWorkflowResult>;
  onRerunMetaInstructionBranches?: (node: CanvasNodeData, branchIds?: string[]) => void;
  onOpenImagePreview: (assetId: string, title: string) => void;
  onDownloadImage: (assetId: string, title: string) => void;
  onOpenImageEdit: (node: CanvasNodeData) => void;
  onOpenMultiAngle: (node: CanvasNodeData) => void;
  onOpenSmartLayer: (node: CanvasNodeData) => void;
  onSplitImageGrid?: (node: CanvasNodeData, spec: ImageGridSplitSpec) => void | Promise<void>;
  onStartAnnotation?: (node: CanvasNodeData) => void;
  onStartMoveScale?: (node: CanvasNodeData) => void;
  onConnectStart: (event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: CanvasEdgeHandle) => void;
  onResizeStart: (event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: ResizeHandle) => void;
  onClearReferenceInputs?: (nodeId: string) => number;
  onReorderReferenceInputSlots?: (nodeId: string, edgeIds: string[]) => void;
  onResultReviewOpenChange: (nodeId: string, open: boolean) => void;
  onUseHistoryAsReference: (node: CanvasNodeData, item: CanvasGenerationHistoryItem) => void | Promise<void>;
  onCreateBranchFromHistory: (node: CanvasNodeData, item: CanvasGenerationHistoryItem) => void | Promise<void>;
  onSetHistoryOutput: (node: CanvasNodeData, item: CanvasGenerationHistoryItem) => void | Promise<void>;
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

interface NodeRenderBoundaryProps {
  node: CanvasNodeData;
  children: ReactNode;
  onDelete: (id: string) => void;
}

interface NodeRenderBoundaryState {
  error?: Error;
}

function useNodeLayerPropChangeDiagnostics(props: Record<string, unknown>) {
  const previousRef = useRef<Record<string, unknown> | undefined>(undefined);
  const previous = previousRef.current;
  if (previous) {
    const changed = Object.keys(props).filter((key) => previous[key] !== props[key]);
    if (changed.length) {
      recordCanvasDiagnosticEvent('NodeLayer.propsChanged', { keys: changed.sort().join(',') });
    }
  }
  previousRef.current = props;
}

class NodeRenderBoundary extends Component<NodeRenderBoundaryProps, NodeRenderBoundaryState> {
  state: NodeRenderBoundaryState = {};

  static getDerivedStateFromError(error: Error): NodeRenderBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Canvas node render failed', {
      nodeId: this.props.node.id,
      nodeType: this.props.node.type,
      message: error.message,
      stack: info.componentStack,
    });
  }

  componentDidUpdate(previousProps: NodeRenderBoundaryProps) {
    if (
      this.state.error &&
      (
        previousProps.node.id !== this.props.node.id ||
        previousProps.node.type !== this.props.node.type ||
        previousProps.node.updatedAt !== this.props.node.updatedAt
      )
    ) {
      this.setState({ error: undefined });
    }
  }

  render() {
    if (!this.state.error) {
      return this.props.children;
    }

    const { node, onDelete } = this.props;
    return (
      <div
        className="free-node canvas-node canvas-node--render-error"
        style={{ width: node.size.width, minHeight: Math.min(node.size.height, 260) }}
      >
        <button
          className="node-delete-button"
          type="button"
          title="删除节点"
          onClick={() => onDelete(node.id)}
        >
          删除
        </button>
        <div className="node-card-header">
          <div>
            <strong>{node.title || node.type}</strong>
            <small>节点渲染失败，画布已继续打开</small>
          </div>
        </div>
        <p className="free-node-error">{this.state.error.message}</p>
      </div>
    );
  }
}

function stopDragPreviewTitlePointer(event: PointerEvent<HTMLInputElement>) {
  event.preventDefault();
  event.stopPropagation();
}

function LightweightAgentDragFrame({
  selected,
  snapshot,
}: {
  selected: boolean;
  snapshot: CanvasNodeRenderSnapshot;
}) {
  const meta = canvasNodeTypeMeta(snapshot.type);
  const statusClass = canvasStatusClass(snapshot.status);
  const statusLabel = canvasStatusLabel(snapshot.status);
  const style = {
    '--agent-drag-width': `${snapshot.size.width}px`,
    '--agent-drag-height': `${Math.max(44, snapshot.size.height)}px`,
  } as CSSProperties;

  return (
    <div
      className={[
        'free-node',
        'canvas-node',
        'free-node--agent',
        'is-agent-drag-preview',
        'is-lightweight-drag-node',
        'is-dragging-node',
        selected ? 'is-selected selected' : '',
      ].filter(Boolean).join(' ')}
      data-testid="canvas-node-card"
      data-canvas-surface="node-card"
      data-canvas-node-status={snapshot.status}
      data-node-id={snapshot.id}
      data-node-type={snapshot.type}
      style={style}
      aria-label={snapshot.title}
    >
      <CanvasNodeHeader
        icon={meta.icon}
        typeLabel={meta.label}
        title={snapshot.title}
        titleAriaLabel="Agent node title"
        statusClass={statusClass}
        statusLabel={statusLabel}
        onTitlePointerDown={stopDragPreviewTitlePointer}
        onTitleChange={() => undefined}
      />
      <div className="agent-node-drag-preview-body" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
    </div>
  );
}

interface FullNodeFrameContentProps extends Omit<NodeFrameProps, 'registerNodeElement' | 'annotationFocusNodeId'> {
  selected: boolean;
  isDragging: boolean;
  annotationFocus: boolean;
}

const FullNodeFrameContent = memo(function FullNodeFrameContent({
  nodeId,
  textProviders,
  imageProviders,
  activeImageProviderId,
  videoProviders = [],
  activeVideoProviderId,
  activeImageTool,
  knowledgeRecordCount,
  knowledgeVectorStatus,
  inputSummary,
  inputTextSources,
  referenceAssetIds,
  referenceMentionCandidates,
  previewAssetIds,
  previewSourceState,
  referenceInputSlots,
  resultReviewNodeId,
  isModelCallNode,
  selected,
  isDragging,
  annotationFocus,
  onPointerDown,
  onSelect,
  onDelete,
  onPatch,
  onGenerate,
  onFocusNode,
  onCreateCodexImageWorkflow,
  onRerunMetaInstructionBranches,
  onOpenImagePreview,
  onDownloadImage,
  onOpenImageEdit,
  onOpenMultiAngle,
  onOpenSmartLayer,
  onSplitImageGrid,
  onStartAnnotation,
  onStartMoveScale,
  onConnectStart,
  onResizeStart,
  onClearReferenceInputs,
  onReorderReferenceInputSlots,
  onResultReviewOpenChange,
  onUseHistoryAsReference,
  onCreateBranchFromHistory,
  onSetHistoryOutput,
}: FullNodeFrameContentProps) {
  const node = useCanvasDataStore(selectCanvasNodeById(nodeId));
  useCanvasRenderDiagnostics('FullNodeFrameContent', {
    nodeId,
    nodeType: node?.type,
    selected,
    isDragging,
  });

  if (!node) {
    return null;
  }

  const modelCall = isModelCallNode(node);
  const supportsGeneratorInputs = modelCall || node.type === 'video';
  const supportsNodeInputs = supportsGeneratorInputs || node.type === 'agent';
  const supportsMediaInputPreview = node.type === 'image' || node.type === 'video';

  return (
    <NodeRenderBoundary node={node} onDelete={onDelete}>
      <MemoCanvasNode
        node={node}
        textProviders={textProviders}
        imageProviders={imageProviders}
        activeImageProviderId={activeImageProviderId}
        videoProviders={videoProviders}
        activeVideoProviderId={activeVideoProviderId}
        knowledgeRecordCount={knowledgeRecordCount}
        knowledgeVectorStatus={knowledgeVectorStatus}
        selected={selected}
        isDragging={isDragging}
        annotationFocus={annotationFocus}
        imageToolMode={activeImageTool?.nodeId === nodeId ? activeImageTool.mode : undefined}
        isConnectTarget={false}
        inputSummary={supportsNodeInputs ? inputSummary : undefined}
        inputTextSources={supportsNodeInputs ? inputTextSources : undefined}
        referenceAssetIds={supportsNodeInputs ? referenceAssetIds : undefined}
        referenceMentionCandidates={referenceMentionCandidates}
        inputPreviewAssetIds={supportsMediaInputPreview ? previewAssetIds : undefined}
        inputPreviewSourceState={supportsMediaInputPreview ? previewSourceState : undefined}
        referenceInputSlots={supportsGeneratorInputs ? referenceInputSlots : undefined}
        resultReviewOpen={resultReviewNodeId === nodeId}
        onPointerDown={onPointerDown}
        onSelect={onSelect}
        onDelete={onDelete}
        onPatch={onPatch}
        onGenerate={onGenerate}
        onFocusNode={onFocusNode}
        onCreateCodexImageWorkflow={onCreateCodexImageWorkflow}
        onRerunMetaInstructionBranches={onRerunMetaInstructionBranches}
        onOpenImagePreview={onOpenImagePreview}
        onDownloadImage={onDownloadImage}
        onOpenImageEdit={onOpenImageEdit}
        onOpenMultiAngle={onOpenMultiAngle}
        onOpenSmartLayer={onOpenSmartLayer}
        onSplitImageGrid={onSplitImageGrid}
        onStartAnnotation={onStartAnnotation}
        onStartMoveScale={onStartMoveScale}
        onConnectStart={onConnectStart}
        onResizeStart={onResizeStart}
        onClearReferenceInputs={onClearReferenceInputs}
        onReorderReferenceInputSlots={onReorderReferenceInputSlots}
        onResultReviewOpenChange={onResultReviewOpenChange}
        onUseHistoryAsReference={onUseHistoryAsReference}
        onCreateBranchFromHistory={onCreateBranchFromHistory}
        onSetHistoryOutput={onSetHistoryOutput}
      />
    </NodeRenderBoundary>
  );
});

const NodeFrame = memo(function NodeFrame({
  nodeId,
  registerNodeElement,
  annotationFocusNodeId,
  previewAssetIds,
  onPointerDown,
  onSelect,
  onOpenImagePreview,
  ...fullNodeFrameProps
}: NodeFrameProps) {
  const snapshot = useCanvasDataStore(selectCanvasNodeRenderSnapshotById(nodeId));
  const compactNode = useCanvasDataStore(selectCanvasNodeById(nodeId));
  const selected = useCanvasInteractionStore(selectCanvasNodeSelected(nodeId));
  const isDragging = useCanvasDragStore(selectCanvasNodeDragging(nodeId));
  const annotationFocus = annotationFocusNodeId === nodeId;
  useCanvasRenderDiagnostics('NodeFrame', {
    nodeId,
    nodeType: snapshot?.type,
    selected,
    isDragging,
  });
  const setNodeElement = useCallback((element: HTMLDivElement | null) => {
    registerNodeElement(nodeId, element);
  }, [nodeId, registerNodeElement]);
  const setFrameElement = useCallback((element: HTMLDivElement | null) => {
    setNodeElement(element);
  }, [setNodeElement]);
  if (!snapshot) {
    return null;
  }

  const hasLivePreviewSourceState = snapshot.isImagePreview && Boolean(
    fullNodeFrameProps.previewSourceState?.isRunning ||
      fullNodeFrameProps.previewSourceState?.hasError,
  );
  // Image generators keep the full card after deselection. Switching their
  // generated preview to the compact surface can leave the card blank while
  // its edge remains visible.
  const useCompactImageSurface = !snapshot.isImageGenerator &&
    snapshot.compactEligible &&
    (!selected || snapshot.type === 'result') &&
    !hasLivePreviewSourceState;
  const useCompactGeneratorConfig = compactNode
    ? isCompactGeneratorConfigPresentation(compactNode, selected) && !hasLivePreviewSourceState
    : false;
  const useCompactPromptCard = !selected && (snapshot.type === 'prompt' || snapshot.type === 'text');
  const hasNodeAffordances = selected || (!useCompactImageSurface && Boolean(fullNodeFrameProps.referenceInputSlots?.length));
  const useLightweightAgentDragFrame = isDragging && snapshot.type === 'agent' && !annotationFocus;
  const renderFrameConnectionHandles = Boolean(
    !useLightweightAgentDragFrame &&
      compactNode &&
      (
        snapshot.isImagePreview ||
        snapshot.isResult
      ),
  );

  return (
    <div
      ref={setFrameElement}
      className={[
        'node-position',
        selected ? 'is-selected' : '',
        isDragging ? 'is-dragging' : '',
        annotationFocus ? 'is-annotation-focus' : '',
        hasNodeAffordances ? 'has-node-affordances' : '',
        renderFrameConnectionHandles && !annotationFocus ? 'has-frame-connection-handles' : '',
      ].filter(Boolean).join(' ')}
      data-testid="canvas-node"
      data-canvas-surface="node-frame"
      data-node-id={snapshot.id}
      data-node-type={snapshot.type}
      role="button"
      aria-roledescription="canvas node"
      style={{ transform: `translate3d(${snapshot.position.x}px, ${snapshot.position.y}px, 0)` }}
      onMouseDown={annotationFocus ? undefined : (event) => {
        event.stopPropagation();
      }}
      onPointerDown={annotationFocus ? undefined : (event) => {
        event.stopPropagation();
      }}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      {renderFrameConnectionHandles && compactNode && !annotationFocus ? (
        <NodeConnectionHandles
          node={compactNode}
          selected={selected}
          hideLeftHandle={snapshot.isImagePreview}
          showBottomRightHandle={snapshot.type === 'result'}
          onConnectStart={fullNodeFrameProps.onConnectStart}
        />
      ) : null}
      {useLightweightAgentDragFrame ? (
        <LightweightAgentDragFrame
          snapshot={snapshot}
          selected={selected}
        />
      ) : useCompactPromptCard && compactNode ? (
        <CompactPromptCard
          node={compactNode}
          isDragging={isDragging}
          onPointerDown={onPointerDown}
          onSelect={onSelect}
          onConnectStart={fullNodeFrameProps.onConnectStart}
        />
      ) : useCompactGeneratorConfig && compactNode ? (
        <CompactGeneratorConfigCard
          node={compactNode}
          referenceAssetIds={fullNodeFrameProps.referenceAssetIds}
          showReferenceInputHandle={Boolean(fullNodeFrameProps.referenceInputSlots?.some((slot) => slot.edgeId))}
          showPromptInputHandle={Boolean(fullNodeFrameProps.inputTextSources?.length)}
          isDragging={isDragging}
          onPointerDown={onPointerDown}
          onSelect={onSelect}
          onConnectStart={fullNodeFrameProps.onConnectStart}
        />
      ) : useCompactImageSurface ? (
        <CompactImageSurfaceCard
          snapshot={snapshot}
          inputPreviewAssetIds={snapshot.isImagePreview ? previewAssetIds : undefined}
          isDragging={isDragging}
          selected={selected}
          annotationFocus={annotationFocus}
          onPointerDown={onPointerDown}
          onSelect={onSelect}
          onOpenImagePreview={onOpenImagePreview}
        />
      ) : (
        <FullNodeFrameContent
          nodeId={nodeId}
          previewAssetIds={previewAssetIds}
          selected={selected}
          isDragging={isDragging}
          annotationFocus={annotationFocus}
          onPointerDown={onPointerDown}
          onSelect={onSelect}
          onOpenImagePreview={onOpenImagePreview}
          {...fullNodeFrameProps}
        />
      )}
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
  useNodeLayerPropChangeDiagnostics({
    nodeIds,
    inputSummaryByNodeId,
    inputTextSourcesByNodeId,
    inputReferenceAssetIdsByNodeId,
    inputPreviewAssetIdsByNodeId,
    inputPreviewSourceStateByNodeId,
    inputReferenceSlotsByNodeId,
    ...nodeFrameProps,
  });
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
