import type { PointerEvent, RefObject } from 'react';
import type { AssistantImageAttachment } from '../../assistant/assistantTypes';
import type { WorkflowCanvasAnnotationCommands } from '../../canvas/workflow/useWorkflowCanvasAnnotationCommands';
import type { WorkflowCanvasStableActions } from '../../canvas/workflow/useWorkflowCanvasStableActions';
import type { ProviderConfig } from '../../services/llm';
import type { getLatestSystemAnnouncement } from '../../system-announcements/announcements';
import type {
  CanvasEdgeData,
  CanvasGenerationConfig,
  CanvasImagePreviewSourceState,
  CanvasNodeData,
  CanvasNodeType,
  CanvasPanMode,
  CanvasPoint,
  CanvasPrefs,
  CanvasViewport,
  ImageProviderConfig,
  VideoProviderConfig,
} from '../../types';
import type { CanvasNodePieMenuState } from '../../canvas/features/create-menu/canvasNodePieMenu';
import type { CanvasRect } from '../../canvas/features/viewport/viewportGeometry';
import type { CodexAspectRatioDialogState } from './CanvasDialogs';
import type { CanvasConnectionActionType, ConnectionActionMenuState } from './CanvasContextMenus';
import type { CanvasMinimapEdgeItem, CanvasMinimapNodeItem, CanvasSelectedNodeSummary } from './CanvasHud';
import type { ImagePreviewSelection } from './nodes/image-preview/ImagePreviewModal';
import type { WorkflowCanvasRootViewProps } from './WorkflowCanvasRootView';
import type { ImagePreviewDownloadTarget } from '../../canvas/features/image-preview/imagePreviewBatchDownload';

export type SystemAnnouncement = ReturnType<typeof getLatestSystemAnnouncement>;

export type RootViewEventProps = Pick<
  WorkflowCanvasRootViewProps,
  | 'fileInputRef'
  | 'canvasImportRef'
  | 'onImageFileChange'
  | 'onCanvasImportChange'
  | 'canvasRef'
  | 'onPointerDown'
  | 'onPointerMove'
  | 'onPointerUp'
  | 'onPointerCancel'
  | 'onLostPointerCapture'
  | 'onDoubleClick'
  | 'onWheel'
  | 'onContextMenu'
  | 'onDragOver'
  | 'onDragLeave'
  | 'onDrop'
  | 'worldLayerProps'
>;

export interface RootViewShellProps {
  dragOver: boolean;
  logsOpen: boolean;
  selectedCanvasNodeIds: string[];
  imageHeavyCullingEnabled: boolean;
  lowEffects: boolean;
  rasterImageLayerEnabled: boolean;
  aiAssistantCollapsed: boolean;
  agentEngine: string;
  canvasPanMode: CanvasPanMode;
  spacePanActive: boolean;
  annotationCommands: WorkflowCanvasAnnotationCommands;
  canvasPrefs: CanvasPrefs;
}

export interface RootViewWorkspaceParams {
  projectName?: string;
  canvasName?: string;
  apiSettingsOpen: boolean;
  knowledgePanelOpen: boolean;
  openImageFilePicker: () => void;
  onOpenProjects: () => void;
  onOpenCanvas: () => void;
  onOpenCanvasSwitcher?: () => void;
  onOpenImageStudio: () => void;
  onOpenVideoStudio: () => void;
  onOpenAssetLibrary: () => void;
  onOpenKnowledge: () => void;
  onOpenSettings: () => void;
  clearNodeSelection: () => void;
  setAiAssistantCollapsed: (collapsed: boolean) => void;
}

export interface RootViewTopbarParams {
  projectName?: string;
  canvasName?: string;
  onOpenCanvasWorkspace?: () => void;
  canvasPrefs: CanvasPrefs;
  nodes: CanvasNodeData[];
  renderableCanvasEdges: CanvasEdgeData[];
  knowledgePanelOpen: boolean;
  seenAnnouncementVersion: string | undefined;
  systemAnnouncement: SystemAnnouncement;
  apiSettingsOpen: boolean;
  setAiAssistantCollapsed: (collapsed: boolean) => void;
  aiAssistantCollapsed?: boolean;
  layoutInspectorOpen?: boolean;
  layoutIssueCount?: number;
  onAutoLayout?: () => void;
  onToggleLayoutInspector?: () => void;
}

export interface RootViewDialogParams {
  apiSettingsRef: RefObject<HTMLDivElement | null>;
  apiSettingsOpen: boolean;
  announcementOpen: boolean;
  systemAnnouncement: SystemAnnouncement;
  dismissSystemAnnouncement: () => void;
  cleanupDialogOpen: boolean;
  cleanupRunning: boolean;
  setCleanupDialogOpen: (open: boolean) => void;
  cleanupCanvas: () => Promise<void> | void;
  codexAspectRatioDialog: CodexAspectRatioDialogState | null;
  resolveCodexAspectRatioChoice: (aspectRatio: CanvasGenerationConfig['aspectRatio'] | undefined) => void;
  previewImage: ImagePreviewSelection | null;
  setPreviewImage: (image: ImagePreviewSelection | null) => void;
  editingImageNode: CanvasNodeData | undefined;
  multiAngleImageNode: CanvasNodeData | undefined;
  imageProviders: ImageProviderConfig[];
  activeImageProviderId?: string;
  closeImageEditWorkspace: () => void;
  closeMultiAngleWorkspace: () => void;
  generateMultiAngleImages: (
    node: CanvasNodeData,
    settings: NonNullable<CanvasNodeData['multiAngleState']>,
    signal?: AbortSignal,
    onProgress?: (completed: number, total: number) => void,
  ) => Promise<import('../../canvas/features/multi-angle').MultiAngleGenerationResult>;
  updateCanvasNode: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
  logsOpen: boolean;
  canvasPrefs: CanvasPrefs;
}

export interface RootViewAssistantParams {
  currentProjectId: string | null | undefined;
  knowledgePanelOpen: boolean;
  nodes: CanvasNodeData[];
  getKnowledgeCanvasSnapshot: () => { nodes: CanvasNodeData[]; edges: CanvasEdgeData[] };
  deferredInspectorNode?: CanvasNodeData;
  knowledgePanelInitialPosition: CanvasPoint;
  deferredSelectedNodes: CanvasNodeData[];
  deferredSelectedNodeIds: string[];
  activeTextProvider?: ProviderConfig;
  imageProviders: ImageProviderConfig[];
  selectedNodeContextText: string;
  selectedNodeContextImages: AssistantImageAttachment[];
  codexGeneratedImageAssetIds: string[];
  aiAssistantCollapsed: boolean;
  setAiAssistantCollapsed: (collapsed: boolean) => void;
}

export interface RootViewOverlayParams {
  registerSelectionBoxElement: (element: HTMLDivElement | null) => void;
  minimapNodes: CanvasMinimapNodeItem[];
  minimapEdges: CanvasMinimapEdgeItem[];
  selectedCanvasNodeIdSet: ReadonlySet<string>;
  minimapViewportOverlayStyle: WorkflowCanvasRootViewProps['overlayLayerProps']['minimapProps']['minimapViewportStyle'];
  liveViewport: CanvasViewport;
  nodes: CanvasNodeData[];
  canvasEdges: CanvasEdgeData[];
  selectedBounds?: CanvasRect;
  selectedCanvasNodeIds: string[];
  renderableCanvasEdges: CanvasEdgeData[];
  deferredSelectedNodeSummaries: CanvasSelectedNodeSummary[];
  deferredSelectedNodeIds: string[];
  deferredSelectedImageGeneratorCount: number;
  deferredSelectedImageGeneratorRunningCount: number;
  selectedImagePreviewNodes: CanvasNodeData[];
  selectedImagePreviewEditNode: CanvasNodeData | undefined;
  selectedImagePreviewDownloadTarget: { assetId: string; title: string } | undefined;
  selectedImagePreviewDownloadTargets: ImagePreviewDownloadTarget[];
  selectedHiddenImagePreviewCount: number;
  selectedCollapsedImagePreviewCount: number;
  inputSummaryByNodeId: Map<string, { images: number; texts: number }>;
  inputReferenceAssetIdsByNodeId: Map<string, string[]>;
  inputPreviewAssetIdsByNodeId: Map<string, string[]>;
  inputPreviewSourceStateByNodeId: Map<string, CanvasImagePreviewSourceState>;
  selectedCanvasEdgeId?: string;
  canvasPrefs: CanvasPrefs;
  canvasPanMode: CanvasPanMode;
  spacePanActive: boolean;
  updateCanvasPrefs: (patch: Partial<CanvasPrefs>) => void;
  updateCanvasPanMode: (mode: CanvasPanMode) => void;
  connectionActionMenu: ConnectionActionMenuState | null;
  createNodeFromConnectionAction: (type: CanvasConnectionActionType, state: ConnectionActionMenuState) => void;
  closeConnectionActionMenu: () => void;
  menu: CanvasNodePieMenuState | null;
  openImageFilePicker: () => void;
  addNode: (type: CanvasNodeType, position?: CanvasPoint) => void;
  addImagePreviewNode: (position?: CanvasPoint) => void;
  addImageGenerationNode: (position?: CanvasPoint) => CanvasNodeData;
  addVideoReferenceTemplate: (position?: CanvasPoint) => void;
  closeCreateMenu: () => void;
  pasteImageAt: () => Promise<void> | void;
  textProviders: ProviderConfig[];
  imageProviders: ImageProviderConfig[];
  videoProviders: VideoProviderConfig[];
  deferredInspectorNode?: CanvasNodeData;
  clearNodeSelection: () => void;
  expandedHistoryNodeIds: ReadonlySet<string>;
  resultReviewNodeId?: string;
  setResultReviewOpen: (nodeId: string, open: boolean) => void;
  updateCanvasNode: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
  onFocusWorkflowTemplateNode: (nodeId: string) => void;
  startMultiSelectionConnect: (
    event: PointerEvent<HTMLButtonElement>,
    sourceNodeIds: string[],
    startWorld: CanvasPoint,
  ) => void;
  connectMultiSelectionToTarget: (sourceNodeIds: string[], target: CanvasNodeData | string) => unknown;
  layoutInspectorOpen?: boolean;
  layoutReport?: import('../../canvas/layout/canvasAutoLayout').LayoutDiagnosticReport;
  onAutoLayout?: () => void;
  onCloseLayoutInspector?: () => void;
}

export interface RootViewAnnotationToolbarParams {
  annotationToolbarVisible: boolean;
  annotationToolbarPlacement?: {
    style?: WorkflowCanvasRootViewProps['annotationToolbarProps']['placementStyle'];
    placement?: WorkflowCanvasRootViewProps['annotationToolbarProps']['placement'];
  } | null;
}

export interface UseWorkflowCanvasRootViewPropsParams extends RootViewEventProps {
  stableActions: WorkflowCanvasStableActions;
  shell: RootViewShellProps;
  workspace: RootViewWorkspaceParams;
  topbar: RootViewTopbarParams;
  dialog: RootViewDialogParams;
  assistant: RootViewAssistantParams;
  overlay: RootViewOverlayParams;
  annotationToolbar: RootViewAnnotationToolbarParams;
}
