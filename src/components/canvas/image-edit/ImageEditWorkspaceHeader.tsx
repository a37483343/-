import { Check, Download, FileJson, Layers, Redo2, Undo2, WandSparkles, X } from 'lucide-react';

interface ImageEditWorkspaceHeaderProps {
  title?: string;
  running: boolean;
  canUndo: boolean;
  canRedo: boolean;
  activeLayerIsOutput: boolean;
  hasActiveLayer: boolean;
  hasLayerAssets: boolean;
  hasEditLayers: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSetActiveLayerAsOutput: () => void;
  onFlattenVisibleComposition: () => void;
  onDownloadWorkflowJson: () => void;
  onDownloadVisibleComposition: () => void;
  onClose: () => void;
}

const DEFAULT_TITLE = '\u56fe\u7247\u7cbe\u4fee';
const WORKSPACE_SUBTITLE = '\u56fe\u5c42\u7cbe\u4fee \u00b7 \u5c40\u90e8\u8499\u7248 \u00b7 \u524d\u540e\u5bf9\u6bd4';
const UNDO_TITLE = '\u64a4\u9500\u56fe\u5c42\u7f16\u8f91';
const REDO_TITLE = '\u91cd\u505a\u56fe\u5c42\u7f16\u8f91';
const CURRENT_OUTPUT_LABEL = '\u5f53\u524d\u8282\u70b9\u8f93\u51fa';
const SET_OUTPUT_LABEL = '\u8bbe\u4e3a\u8282\u70b9\u8f93\u51fa';
const FLATTEN_LABEL = '\u5408\u6210\u4e3a\u56fe\u5c42';
const EXPORT_WORKFLOW_TITLE = '\u5bfc\u51fa\u5de5\u4f5c\u6d41 JSON';
const DOWNLOAD_COMPOSITION_TITLE = '\u4e0b\u8f7d\u5f53\u524d\u5408\u6210\u56fe';
const GENERATING_CLOSE_TITLE = '\u751f\u6210\u4e2d\u6682\u4e0d\u53ef\u5173\u95ed';
const CLOSE_TITLE = '\u5173\u95ed';

export function ImageEditWorkspaceHeader({
  title,
  running,
  canUndo,
  canRedo,
  activeLayerIsOutput,
  hasActiveLayer,
  hasLayerAssets,
  hasEditLayers,
  onUndo,
  onRedo,
  onSetActiveLayerAsOutput,
  onFlattenVisibleComposition,
  onDownloadWorkflowJson,
  onDownloadVisibleComposition,
  onClose,
}: ImageEditWorkspaceHeaderProps) {
  return (
    <header className="image-edit-workspace__header">
      <div className="image-edit-title">
        <span><WandSparkles size={17} /></span>
        <div>
          <strong>{title || DEFAULT_TITLE}</strong>
          <small>{WORKSPACE_SUBTITLE}</small>
        </div>
      </div>
      <div className="image-edit-header-actions">
        <button
          className="image-edit-icon-button"
          data-testid="image-edit-undo"
          type="button"
          title={UNDO_TITLE}
          disabled={!canUndo || running}
          onClick={onUndo}
        >
          <Undo2 size={16} />
        </button>
        <button
          className="image-edit-icon-button"
          data-testid="image-edit-redo"
          type="button"
          title={REDO_TITLE}
          disabled={!canRedo || running}
          onClick={onRedo}
        >
          <Redo2 size={16} />
        </button>
        <button data-testid="image-edit-set-output" type="button" onClick={onSetActiveLayerAsOutput} disabled={!hasActiveLayer}>
          <Check size={15} />
          <span>{activeLayerIsOutput ? CURRENT_OUTPUT_LABEL : SET_OUTPUT_LABEL}</span>
        </button>
        <button data-testid="image-edit-flatten" type="button" onClick={onFlattenVisibleComposition} disabled={!hasLayerAssets || running}>
          <Layers size={15} />
          <span>{FLATTEN_LABEL}</span>
        </button>
        <button className="image-edit-icon-button" data-testid="image-edit-export-workflow" type="button" title={EXPORT_WORKFLOW_TITLE} onClick={onDownloadWorkflowJson} disabled={!hasEditLayers}>
          <FileJson size={16} />
        </button>
        <button className="image-edit-icon-button" data-testid="image-edit-download-composition" type="button" title={DOWNLOAD_COMPOSITION_TITLE} onClick={onDownloadVisibleComposition} disabled={!hasLayerAssets}>
          <Download size={16} />
        </button>
        <button className="image-edit-icon-button" data-testid="image-edit-workspace-close" type="button" title={running ? GENERATING_CLOSE_TITLE : CLOSE_TITLE} disabled={running} onClick={onClose}>
          <X size={18} />
        </button>
      </div>
    </header>
  );
}
