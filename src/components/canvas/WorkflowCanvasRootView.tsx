import type { ComponentProps, RefObject } from 'react';
import { workflowCanvasRootClassName } from '../../canvas/workflow/workflowCanvasRootClassName';
import type { CanvasPrefs } from '../../types';
import { AnnotationToolbar } from './AnnotationToolbar';
import { CanvasTopbar } from './CanvasTopbar';
import { CanvasWorkspaceRail } from './CanvasWorkspaceRail';
import { WorkflowCanvasAssistantLayer } from './WorkflowCanvasAssistantLayer';
import { WorkflowCanvasDialogLayer } from './WorkflowCanvasDialogLayer';
import { WorkflowCanvasOverlayLayer } from './WorkflowCanvasOverlayLayer';
import { WorkflowCanvasWorldLayer } from './WorkflowCanvasWorldLayer';

export interface WorkflowCanvasRootViewProps {
  fileInputRef: RefObject<HTMLInputElement | null>;
  canvasImportRef: RefObject<HTMLInputElement | null>;
  onImageFileChange: ComponentProps<'input'>['onChange'];
  onCanvasImportChange: ComponentProps<'input'>['onChange'];
  canvasRef: RefObject<HTMLDivElement | null>;
  dragOver: boolean;
  logsOpen: boolean;
  hasSelection: boolean;
  hasMultiSelection: boolean;
  imageHeavyCullingEnabled: boolean;
  lowEffects: boolean;
  rasterImageLayerEnabled: boolean;
  hasWorkflowTemplate: boolean;
  aiAssistantCollapsed: boolean;
  agentEngine: string;
  themeMode: 'light' | 'dark';
  canvasPanMode: string;
  spacePanActive: boolean;
  annotationMode: boolean;
  moveScaleMode: boolean;
  annotationToolbarExpanded: boolean;
  canvasPrefs: CanvasPrefs;
  onPointerDown: ComponentProps<'div'>['onPointerDown'];
  onPointerMove: ComponentProps<'div'>['onPointerMove'];
  onPointerUp: ComponentProps<'div'>['onPointerUp'];
  onPointerCancel: ComponentProps<'div'>['onPointerCancel'];
  onLostPointerCapture: ComponentProps<'div'>['onLostPointerCapture'];
  onDoubleClick: ComponentProps<'div'>['onDoubleClick'];
  onWheel?: ComponentProps<'div'>['onWheel'];
  onContextMenu: ComponentProps<'div'>['onContextMenu'];
  onDragOver: ComponentProps<'div'>['onDragOver'];
  onDragLeave: ComponentProps<'div'>['onDragLeave'];
  onDrop: ComponentProps<'div'>['onDrop'];
  workspaceRailProps: ComponentProps<typeof CanvasWorkspaceRail>;
  topbarProps: ComponentProps<typeof CanvasTopbar>;
  dialogLayerProps: ComponentProps<typeof WorkflowCanvasDialogLayer>;
  worldLayerProps: ComponentProps<typeof WorkflowCanvasWorldLayer>;
  assistantLayerProps: ComponentProps<typeof WorkflowCanvasAssistantLayer>;
  overlayLayerProps: ComponentProps<typeof WorkflowCanvasOverlayLayer>;
  annotationToolbarProps: ComponentProps<typeof AnnotationToolbar>;
}

export function WorkflowCanvasRootView({
  fileInputRef,
  canvasImportRef,
  onImageFileChange,
  onCanvasImportChange,
  canvasRef,
  dragOver,
  logsOpen,
  hasSelection,
  hasMultiSelection,
  imageHeavyCullingEnabled,
  lowEffects,
  rasterImageLayerEnabled,
  hasWorkflowTemplate,
  aiAssistantCollapsed,
  agentEngine,
  themeMode,
  canvasPanMode,
  spacePanActive,
  annotationMode,
  moveScaleMode,
  annotationToolbarExpanded,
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
}: WorkflowCanvasRootViewProps) {
  return (
    <section className="canvas-stage">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/heic,image/heif,.heic,.heif"
        multiple
        hidden
        onChange={onImageFileChange}
      />
      <input ref={canvasImportRef} type="file" accept="application/json,.json" hidden onChange={onCanvasImportChange} />
      <div
        className={workflowCanvasRootClassName({
          dragOver,
          logsOpen,
          hasSelection,
          hasMultiSelection,
          imageHeavyCullingEnabled,
          lowEffects,
          rasterImageLayerEnabled,
          hasWorkflowTemplate,
          aiAssistantCollapsed,
          agentEngine,
          themeMode,
          canvasPanMode,
          spacePanActive,
          annotationMode,
          moveScaleMode,
          annotationToolbarExpanded,
          canvasPrefs,
        })}
        ref={canvasRef}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onLostPointerCapture={onLostPointerCapture}
        onDoubleClick={onDoubleClick}
        onWheel={onWheel}
        onAuxClick={(event) => {
          if (event.button === 1) {
            event.preventDefault();
          }
        }}
        onContextMenu={onContextMenu}
        data-testid="workflow-canvas"
        data-canvas-surface="canvas-root"
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <CanvasWorkspaceRail {...workspaceRailProps} />
        <CanvasTopbar {...topbarProps} />
        <WorkflowCanvasDialogLayer {...dialogLayerProps} />
        <WorkflowCanvasWorldLayer {...worldLayerProps} />
        <WorkflowCanvasAssistantLayer {...assistantLayerProps} />
        <WorkflowCanvasOverlayLayer {...overlayLayerProps} />
        <AnnotationToolbar {...annotationToolbarProps} />
      </div>
    </section>
  );
}
