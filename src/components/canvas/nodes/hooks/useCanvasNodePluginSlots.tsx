import { useMemo, type ReactNode, type RefObject } from 'react';
import { isNodeRunning } from '../../../../canvas/features/execution/nodeRunState';
import type { CanvasReferenceMentionCandidate } from '../../../../canvas/referenceMentions';
import type { CanvasNodeData } from '../../../../types';
import type { CanvasNodeViewModule } from '../views/types';

interface UseCanvasNodePluginSlotsOptions {
  nodeView?: CanvasNodeViewModule;
  node: CanvasNodeData;
  selected: boolean;
  isDragging: boolean;
  lightweightImageDragRendering: boolean;
  metaLabel: string;
  config?: CanvasNodeData['generationConfig'];
  videoModelPicker: ReactNode;
  promptEditorRef: RefObject<HTMLTextAreaElement | null>;
  referenceMentionCandidates?: CanvasReferenceMentionCandidate[];
  textModelPicker: ReactNode;
  inlineTextLoading: boolean;
  canRunNode?: boolean;
  runNodeTitle?: string;
  canInlineGenerate: boolean;
  renderAgentControls: () => ReactNode;
  renderGeneratorControls: () => ReactNode;
  renderImagePreviewToolbar: () => ReactNode;
  onPatch: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
  onPatchConfig: (patch: Partial<NonNullable<CanvasNodeData['generationConfig']>>) => void;
  onStopPointerDown: (event: React.PointerEvent<HTMLElement>) => void;
  onCopyText: () => void | Promise<void>;
  onFocusText: () => void;
  onDownloadText: () => void;
  onRunNode: () => void;
  onRunInlineText: () => void | Promise<void>;
  onNextPhase: (label: string) => void;
  onOpenImagePreview: (assetId: string, title: string) => void;
}

export function useCanvasNodePluginSlots({
  nodeView,
  node,
  selected,
  isDragging,
  lightweightImageDragRendering,
  metaLabel,
  config,
  videoModelPicker,
  promptEditorRef,
  referenceMentionCandidates,
  textModelPicker,
  inlineTextLoading,
  canRunNode,
  runNodeTitle,
  canInlineGenerate,
  renderAgentControls,
  renderGeneratorControls,
  renderImagePreviewToolbar,
  onPatch,
  onPatchConfig,
  onStopPointerDown,
  onCopyText,
  onFocusText,
  onDownloadText,
  onRunNode,
  onRunInlineText,
  onNextPhase,
  onOpenImagePreview,
}: UseCanvasNodePluginSlotsOptions) {
  return useMemo(() => {
    const titleActions = nodeView?.renderTitleActions?.({
      node,
      onStopPointerDown,
      onCopyText,
      onFocusText,
      onDownloadText,
    });
    const floatingToolbar = lightweightImageDragRendering ? undefined : nodeView?.renderFloatingToolbar?.({
      node,
      selected,
      isDragging,
      slots: {
        renderImagePreviewToolbar,
      },
    });
    const selectedControls = lightweightImageDragRendering ? undefined : nodeView?.renderSelectedControls?.({
      node,
      metaLabel,
      config,
      videoModelPicker,
      promptEditorRef,
      referenceMentionCandidates,
      textModelPicker,
      inlineTextLoading,
      nodeRunning: isNodeRunning(node.status),
      canRunNode,
      runNodeTitle,
      canInlineGenerate,
      onPatch,
      onPatchConfig,
      onStopPointerDown,
      onRunNode,
      onRunInlineText,
      onNextPhase,
      onOpenImagePreview,
      slots: {
        renderAgentControls,
        renderGeneratorControls,
      },
    });

    return {
      titleActions,
      floatingToolbar,
      selectedControls,
    };
  }, [
    canInlineGenerate,
    canRunNode,
    config,
    inlineTextLoading,
    isDragging,
    lightweightImageDragRendering,
    metaLabel,
    node,
    nodeView,
    onCopyText,
    onDownloadText,
    onFocusText,
    onNextPhase,
    onOpenImagePreview,
    onPatch,
    onPatchConfig,
    onRunInlineText,
    onRunNode,
    onStopPointerDown,
    promptEditorRef,
    referenceMentionCandidates,
    renderAgentControls,
    renderGeneratorControls,
    renderImagePreviewToolbar,
    runNodeTitle,
    selected,
    textModelPicker,
    videoModelPicker,
  ]);
}
