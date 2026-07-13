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
  themeMode: 'light' | 'dark';
  canvasPanMode: string;
  spacePanActive: boolean;
  annotationMode: boolean;
  moveScaleMode: boolean;
  annotationToolbarExpanded: boolean;
  canvasPrefs: {
    showMinimap: boolean;
    reduceTransparency: boolean;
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
  themeMode,
  canvasPanMode,
  spacePanActive,
  annotationMode,
  moveScaleMode,
  annotationToolbarExpanded,
  canvasPrefs,
}: WorkflowCanvasRootClassNameOptions) {
  return [
    'workflow-canvas',
    'free-canvas',
    'canvas-root',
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
    themeMode === 'light' ? 'theme-light' : 'theme-dark',
    canvasPanMode === 'space-left' ? 'pan-mode-space-left' : 'pan-mode-wheel',
    spacePanActive ? 'is-space-pan-ready' : '',
    annotationMode ? 'is-annotation-mode' : '',
    moveScaleMode ? 'is-move-scale-mode' : '',
    annotationToolbarExpanded ? 'is-annotation-toolbar-expanded' : '',
    'reduce-motion',
  ].filter(Boolean).join(' ');
}
