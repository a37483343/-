import { useMemo } from 'react';
import { useWorkflowCanvasAnnotationToolbarProps } from './useWorkflowCanvasAnnotationToolbarProps';
import { useWorkflowCanvasAssistantLayerProps } from './useWorkflowCanvasAssistantLayerProps';
import { useWorkflowCanvasDialogLayerProps } from './useWorkflowCanvasDialogLayerProps';
import { useWorkflowCanvasOverlayLayerProps } from './useWorkflowCanvasOverlayLayerProps';
import { useWorkflowCanvasTopbarProps } from './useWorkflowCanvasTopbarProps';
import { useWorkflowCanvasWorkspaceRailProps } from './useWorkflowCanvasWorkspaceRailProps';
import type { WorkflowCanvasRootViewProps } from './WorkflowCanvasRootView';
import type { UseWorkflowCanvasRootViewPropsParams } from './workflowCanvasRootViewPropTypes';

export function useWorkflowCanvasRootViewProps(params: UseWorkflowCanvasRootViewPropsParams): WorkflowCanvasRootViewProps {
  const {
    fileInputRef,
    canvasImportRef,
    onImageFileChange,
    onCanvasImportChange,
    canvasRef,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onLostPointerCapture,
    onDoubleClick,
    onWheel,
    onContextMenu,
    onDragOver,
    onDragLeave,
    onDrop,
    worldLayerProps,
    shell,
  } = params;
  const {
    dragOver,
    logsOpen,
    selectedCanvasNodeIds,
    imageHeavyCullingEnabled,
    lowEffects,
    rasterImageLayerEnabled,
    aiAssistantCollapsed,
    agentEngine,
    themeMode,
    canvasPanMode,
    spacePanActive,
    annotationCommands,
    canvasPrefs,
  } = shell;

  const workspaceRailProps = useWorkflowCanvasWorkspaceRailProps(params.workspace, params.stableActions);
  const topbarProps = useWorkflowCanvasTopbarProps(params.topbar, params.stableActions);
  const dialogLayerProps = useWorkflowCanvasDialogLayerProps(params.dialog, params.stableActions);
  const assistantLayerProps = useWorkflowCanvasAssistantLayerProps(params.assistant, params.stableActions);
  const overlayLayerProps = useWorkflowCanvasOverlayLayerProps(params.overlay, params.stableActions);
  const annotationToolbarProps = useWorkflowCanvasAnnotationToolbarProps(params.annotationToolbar, annotationCommands);
  const hasWorkflowTemplate = params.overlay.nodes.some((node) => node.workflowTemplate?.kind === 'video-reference');

  return useMemo(() => ({
    fileInputRef,
    canvasImportRef,
    onImageFileChange,
    onCanvasImportChange,
    canvasRef,
    dragOver,
    logsOpen,
    hasSelection: Boolean(selectedCanvasNodeIds.length),
    hasMultiSelection: selectedCanvasNodeIds.length > 1,
    imageHeavyCullingEnabled,
    lowEffects,
    rasterImageLayerEnabled,
    hasWorkflowTemplate,
    aiAssistantCollapsed,
    agentEngine,
    themeMode,
    canvasPanMode,
    spacePanActive,
    annotationMode: Boolean(annotationCommands.annotationMode),
    moveScaleMode: Boolean(annotationCommands.moveScaleMode),
    annotationToolbarExpanded: annotationCommands.toolbarExpanded,
    canvasPrefs,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onLostPointerCapture,
    onDoubleClick,
    onWheel,
    onContextMenu,
    onDragOver,
    onDragLeave,
    onDrop,
    workspaceRailProps,
    topbarProps,
    dialogLayerProps,
    worldLayerProps,
    assistantLayerProps,
    overlayLayerProps,
    annotationToolbarProps,
  }), [
    agentEngine,
    aiAssistantCollapsed,
    annotationCommands.annotationMode,
    annotationCommands.moveScaleMode,
    annotationCommands.toolbarExpanded,
    annotationToolbarProps,
    assistantLayerProps,
    canvasImportRef,
    canvasPanMode,
    canvasPrefs,
    canvasRef,
    dialogLayerProps,
    dragOver,
    fileInputRef,
    imageHeavyCullingEnabled,
    hasWorkflowTemplate,
    logsOpen,
    lowEffects,
    onCanvasImportChange,
    onContextMenu,
    onDoubleClick,
    onDragLeave,
    onDragOver,
    onDrop,
    onImageFileChange,
    onLostPointerCapture,
    onPointerCancel,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onWheel,
    overlayLayerProps,
    rasterImageLayerEnabled,
    selectedCanvasNodeIds.length,
    spacePanActive,
    themeMode,
    topbarProps,
    worldLayerProps,
    workspaceRailProps,
  ]);
}
