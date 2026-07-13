import type { CSSProperties, PointerEvent, ReactNode, RefObject } from 'react';
import type { CanvasReferenceMentionCandidate } from '../../../../canvas/referenceMentions';
import type { CanvasNodeData, CanvasNodeType } from '../../../../types';

export type CanvasNodePatchHandler = (
  id: string,
  patch: Partial<CanvasNodeData>,
  options?: { persist?: boolean; undo?: boolean },
) => void;

export type CanvasNodePointerDownHandler = (event: PointerEvent<HTMLElement>) => void;

export interface CanvasNodeTitleActionsContext {
  node: CanvasNodeData;
  onStopPointerDown: CanvasNodePointerDownHandler;
  onCopyText: () => void | Promise<void>;
  onFocusText: () => void;
  onDownloadText: () => void;
}

export interface CanvasNodePreviewViewContext {
  node: CanvasNodeData;
  selected: boolean;
  previewStyle?: CSSProperties;
  isResult?: boolean;
  isGenerator?: boolean;
  previewAssetId?: string;
  showGenerationProgress?: boolean;
  textEditorRef?: RefObject<HTMLTextAreaElement | null>;
  onPatch: CanvasNodePatchHandler;
  onStopPointerDown: CanvasNodePointerDownHandler;
  slots?: CanvasNodePreviewSlots;
}

export interface CanvasNodePreviewSlots {
  renderImagePreview?: () => ReactNode;
  renderResultPreview?: () => ReactNode;
  renderGeneratorPreview?: () => ReactNode | undefined;
  renderEmptyPreview?: () => ReactNode;
}

export interface CanvasNodeFloatingToolbarContext {
  node: CanvasNodeData;
  selected: boolean;
  isDragging: boolean;
  slots?: CanvasNodeFloatingToolbarSlots;
}

export interface CanvasNodeFloatingToolbarSlots {
  renderImagePreviewToolbar?: () => ReactNode;
}

export interface CanvasNodeSelectedControlsContext {
  node: CanvasNodeData;
  metaLabel: string;
  config?: CanvasNodeData['generationConfig'];
  videoModelPicker?: ReactNode;
  promptEditorRef: RefObject<HTMLTextAreaElement | null>;
  referenceMentionCandidates?: CanvasReferenceMentionCandidate[];
  textModelPicker: ReactNode;
  inlineTextLoading: boolean;
  nodeRunning: boolean;
  canRunNode?: boolean;
  runNodeTitle?: string;
  canInlineGenerate: boolean;
  onPatch: CanvasNodePatchHandler;
  onPatchConfig?: (patch: Partial<NonNullable<CanvasNodeData['generationConfig']>>) => void;
  onStopPointerDown: CanvasNodePointerDownHandler;
  onRunNode?: () => void;
  onRunInlineText: () => void | Promise<void>;
  onNextPhase?: (label: string) => void;
  onOpenImagePreview?: (assetId: string, title: string) => void;
  slots?: CanvasNodeSelectedControlsSlots;
}

export interface CanvasNodeSelectedControlsSlots {
  renderAgentControls?: () => ReactNode;
  renderGeneratorControls?: () => ReactNode;
}

export interface CanvasNodeViewModule<TType extends CanvasNodeType = CanvasNodeType> {
  type: TType;
  renderTitleActions?: (context: CanvasNodeTitleActionsContext) => ReactNode;
  renderPreview?: (context: CanvasNodePreviewViewContext) => ReactNode;
  renderFloatingToolbar?: (context: CanvasNodeFloatingToolbarContext) => ReactNode;
  renderSelectedControls?: (context: CanvasNodeSelectedControlsContext) => ReactNode;
}
