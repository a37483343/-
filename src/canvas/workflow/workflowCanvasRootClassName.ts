import type { CanvasViewMode } from '../../types';

export interface WorkflowCanvasRootClassNameOptions {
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
  canvasPanMode: string;
  spacePanActive: boolean;
  annotationMode: boolean;
  moveScaleMode: boolean;
  annotationToolbarExpanded: boolean;
  canvasPrefs: {
    showMinimap: boolean;
    reduceTransparency: boolean;
    viewMode?: CanvasViewMode;
  };
}

export function workflowCanvasRootClassName({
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
  canvasPanMode,
  spacePanActive,
  annotationMode,
  moveScaleMode,
  annotationToolbarExpanded,
  canvasPrefs,
}: WorkflowCanvasRootClassNameOptions) {
  const modeClass = `canvas-mode-${(canvasPrefs.viewMode ?? 'Canvas').toLowerCase()}`;
  return [
    'workflow-canvas',
    'free-canvas',
    'canvas-root',
    modeClass,
    dragOver ? 'is-drag-over' : '',
    logsOpen ? 'is-logs-open' : '',
    hasSelection ? 'has-selection' : '',
    hasMultiSelection ? 'has-multi-selection' : '',
    canvasPrefs.showMinimap ? 'has-minimap' : '',
    imageHeavyCullingEnabled ? 'is-image-heavy' : '',
    lowEffects ? 'is-low-effects' : '',
    rasterImageLayerEnabled ? 'has-raster-image-layer' : '',
    hasWorkflowTemplate ? 'has-workflow-template' : '',
    canvasPrefs.reduceTransparency ? 'reduce-transparency' : '',
    aiAssistantCollapsed ? 'ai-assistant-collapsed' : 'ai-assistant-expanded',
    !aiAssistantCollapsed && agentEngine === 'codex-sidecar' ? 'codex-sidecar-expanded' : '',
    'theme-light',
    canvasPanMode === 'space-left' ? 'pan-mode-space-left' : 'pan-mode-wheel',
    spacePanActive ? 'is-space-pan-ready' : '',
    annotationMode ? 'is-annotation-mode' : '',
    moveScaleMode ? 'is-move-scale-mode' : '',
    annotationToolbarExpanded ? 'is-annotation-toolbar-expanded' : '',
    'reduce-motion',
  ].filter(Boolean).join(' ');
}
