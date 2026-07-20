import type { MouseEvent, PointerEvent, RefObject } from 'react';
import type { ProviderConfig } from '../../services/llm';
import type { KnowledgeVectorIndexStatus } from '../../knowledge/retrieval/knowledgeRetrieval';
import type { CodexImageWorkflowResult } from '../codexImageWorkflow';
import type { CanvasEdgeCutAction } from '../features/connection/useCanvasEdgeCutAction';
import type { CanvasImageRendererKind } from '../image-layer/types';
import type { AnnotationDraft, MoveScaleDraftPreview } from '../layers/CanvasAnnotationLayer';
import type { AnnotationRect } from '../annotations/annotationGeometry';
import type { ReferenceInputSlot } from '../referenceInputSlots';
import type { GeneratorTextInputSource } from '../generatorInputSources';
import type { CanvasReferenceMentionCandidate } from '../referenceMentions';
import type { ImageGridSplitSpec } from '../features/image-preview/imageGridSplit';
import type {
  CanvasEdgeHandle,
  CanvasGenerationHistoryItem,
  CanvasImageAnnotation,
  CanvasImageMoveScaleOperation,
  CanvasImageMoveScaleState,
  CanvasImagePreviewSourceState,
  CanvasNodeData,
  CanvasPoint,
  CanvasSize,
  CanvasViewport,
  ImageProviderConfig,
  VideoProviderConfig,
} from '../../types';

export type WorkflowCanvasResizeHandle = 'right' | 'bottom' | 'corner';
export type WorkflowCanvasSnapGuideAxis = 'vertical' | 'horizontal';
export type WorkflowCanvasImageToolMode = 'annotate' | 'move-scale';

export interface WorkflowCanvasViewportLayerProps {
  rasterImageLayerEnabled: boolean;
  rasterImageRenderer: CanvasImageRendererKind;
  canvasRef: RefObject<HTMLElement | null>;
  canvasGridRef: RefObject<HTMLDivElement | null>;
  worldElementRef: RefObject<HTMLDivElement | null>;
  viewport: CanvasViewport;
  canvasSize: CanvasSize;
}

export interface WorkflowCanvasEdgeLayerProps {
  edgeIds: string[];
  registerEdgeElement: (edgeId: string, kind: 'visible' | 'hit', element: SVGPathElement | null) => void;
  nodeHandlePoint: (node: CanvasNodeData, handle: CanvasEdgeHandle) => CanvasPoint;
  edgePath: (from: CanvasPoint, to: CanvasPoint) => string;
  onSelectEdge: (edgeId: string) => void;
  onShowEdgeCutAction: (edgeId: string, event: MouseEvent<SVGPathElement>) => void;
  onScheduleHideEdgeCutAction: () => void;
  onContextMenu: (event: MouseEvent<Element>) => void;
}

export interface WorkflowCanvasInteractionLayerProps {
  edgeCutAction: CanvasEdgeCutAction | null;
  registerConnectionDraftElement: (element: SVGPathElement | null) => void;
  onClearEdgeCutHideTimer: () => void;
  onScheduleHideEdgeCutAction: () => void;
  onCutEdge: (edgeId: string) => void;
}

export interface WorkflowCanvasNodeLayerProps {
  nodeIds: string[];
  textProviders: ProviderConfig[];
  imageProviders: ImageProviderConfig[];
  activeImageProviderId?: string;
  videoProviders?: VideoProviderConfig[];
  activeVideoProviderId?: string;
  annotationFocusNodeId?: string;
  activeImageTool?: { nodeId: string; mode: WorkflowCanvasImageToolMode };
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
  onResizeStart: (
    event: PointerEvent<HTMLButtonElement>,
    node: CanvasNodeData,
    handle: WorkflowCanvasResizeHandle,
  ) => void;
  onClearReferenceInputs?: (nodeId: string) => number;
  onReorderReferenceInputSlots?: (nodeId: string, edgeIds: string[]) => void;
  onResultReviewOpenChange: (nodeId: string, open: boolean) => void;
  onUseHistoryAsReference: (node: CanvasNodeData, item: CanvasGenerationHistoryItem) => void | Promise<void>;
  onCreateBranchFromHistory: (node: CanvasNodeData, item: CanvasGenerationHistoryItem) => void | Promise<void>;
  onSetHistoryOutput: (node: CanvasNodeData, item: CanvasGenerationHistoryItem) => void | Promise<void>;
}

export interface WorkflowCanvasSelectionLayerProps {
  registerSnapGuideElement: (axis: WorkflowCanvasSnapGuideAxis, element: HTMLDivElement | null) => void;
}

export interface WorkflowCanvasAnnotationLayerProps {
  nodes: CanvasNodeData[];
  selectedNodeIds: string[];
  registerAnnotationFrameElement: (
    nodeId: string,
    element: SVGSVGElement | null,
    previousElement?: SVGSVGElement | null,
  ) => void;
  selectedAnnotationId?: string;
  draft?: AnnotationDraft | null;
  moveScaleMode?: boolean;
  moveScaleDraft?: MoveScaleDraftPreview | null;
  activeMoveScale?: {
    nodeId: string;
    edit?: CanvasImageMoveScaleState;
    running?: boolean;
  };
  imageRects?: Record<string, AnnotationRect>;
  pendingAnnotation?: {
    nodeId: string;
    annotation: CanvasImageAnnotation;
    imageRect?: AnnotationRect;
  } | null;
  onSelectAnnotation?: (nodeId: string, annotationId: string) => void;
  onMoveScaleOperationChange?: (operation: CanvasImageMoveScaleOperation) => void;
  onMoveScaleStrengthChange?: (strength: number) => void;
  onClearMoveScale?: () => void;
  onRunMoveScale?: () => void;
}

export interface WorkflowCanvasWorldLayerProps {
  viewportLayer: WorkflowCanvasViewportLayerProps;
  edgeLayer: WorkflowCanvasEdgeLayerProps;
  interactionLayer: WorkflowCanvasInteractionLayerProps;
  nodeLayer: WorkflowCanvasNodeLayerProps;
  annotationLayer: WorkflowCanvasAnnotationLayerProps;
  selectionLayer: WorkflowCanvasSelectionLayerProps;
}
