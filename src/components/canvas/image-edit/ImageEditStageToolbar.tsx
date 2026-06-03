import { Eye, EyeOff, Layers, Loader2, PanelRight, RotateCcw, RotateCw, Save } from 'lucide-react';

interface ImageEditStageToolbarProps {
  maskMode: boolean;
  maskStatusLabel: string;
  currentModeLabel: string;
  nativeMaskHint: boolean;
  visibleLayerCount: number;
  activeProviderReady: boolean;
  providerLabel?: string;
  maskVisible: boolean;
  maskHasPaint: boolean;
  compareEnabled: boolean;
  compareReady: boolean;
  hasActiveLayer: boolean;
  activeLayerLocked: boolean;
  uploading: boolean;
  onToggleMaskVisible: () => void;
  onSaveMaskSnapshot: () => void;
  onInvertMask: () => void;
  onToggleCompare: () => void;
  onResetActiveLayerTransform: () => void;
}

const NATIVE_MASK_LABEL = '\u539f\u751f mask';
const FALLBACK_MASK_LABEL = '\u53c2\u8003\u56fe\u964d\u7ea7';
const VISIBLE_LAYER_SUFFIX = '\u4e2a\u53ef\u89c1\u56fe\u5c42';
const PROVIDER_NOT_READY = 'Provider \u672a\u5c31\u7eea';
const HIDE_MASK_TITLE = '\u9690\u85cf\u8499\u7248\u663e\u793a';
const SHOW_MASK_TITLE = '\u663e\u793a\u8499\u7248';
const MASK_VISIBLE_LABEL = '\u8499\u7248\u663e\u793a';
const MASK_HIDDEN_LABEL = '\u8499\u7248\u9690\u85cf';
const SAVE_MASK_TITLE = '\u4fdd\u5b58\u5f53\u524d\u8499\u7248';
const SAVE_MASK_LABEL = '\u4fdd\u5b58\u8499\u7248';
const INVERT_MASK_TITLE = '\u53cd\u9009\u5f53\u524d\u8499\u7248';
const INVERT_LABEL = '\u53cd\u9009';
const MASK_COMPARE_DISABLED_TITLE = '\u5c40\u90e8/\u753b\u7b14\u6a21\u5f0f\u4e0b\u6682\u4e0d\u663e\u793a\u524d\u540e\u5bf9\u6bd4';
const COMPARE_READY_TITLE = '\u5207\u6362\u524d\u540e\u5bf9\u6bd4';
const COMPARE_NOT_READY_TITLE = '\u9009\u62e9\u7ed3\u679c\u56fe\u5c42\u540e\u53ef\u5bf9\u6bd4\u539f\u56fe';
const COMPARE_LABEL = '\u5bf9\u6bd4';
const RESET_TRANSFORM_TITLE = '\u91cd\u7f6e\u56fe\u5c42\u53d8\u6362';
const RESET_LABEL = '\u91cd\u7f6e';
const UPLOADING_LABEL = '\u6b63\u5728\u4e0a\u4f20';

export function ImageEditStageToolbar({
  maskMode,
  maskStatusLabel,
  currentModeLabel,
  nativeMaskHint,
  visibleLayerCount,
  activeProviderReady,
  providerLabel,
  maskVisible,
  maskHasPaint,
  compareEnabled,
  compareReady,
  hasActiveLayer,
  activeLayerLocked,
  uploading,
  onToggleMaskVisible,
  onSaveMaskSnapshot,
  onInvertMask,
  onToggleCompare,
  onResetActiveLayerTransform,
}: ImageEditStageToolbarProps) {
  return (
    <div className="image-edit-stage-toolbar">
      <span>
        {maskMode ? maskStatusLabel : currentModeLabel}
        {maskMode ? ` / ${nativeMaskHint ? NATIVE_MASK_LABEL : FALLBACK_MASK_LABEL}` : ''}
      </span>
      <span>
        <Layers size={14} />
        {visibleLayerCount} {VISIBLE_LAYER_SUFFIX}
      </span>
      <span>
        <PanelRight size={14} />
        {activeProviderReady ? providerLabel : PROVIDER_NOT_READY}
      </span>
      <div className="image-edit-stage-actions">
        {maskMode ? (
          <>
            <button
              type="button"
              className={maskVisible ? 'is-active' : ''}
              title={maskVisible ? HIDE_MASK_TITLE : SHOW_MASK_TITLE}
              onClick={onToggleMaskVisible}
            >
              {maskVisible ? <Eye size={14} /> : <EyeOff size={14} />}
              <span>{maskVisible ? MASK_VISIBLE_LABEL : MASK_HIDDEN_LABEL}</span>
            </button>
            <button type="button" disabled={!maskHasPaint} title={SAVE_MASK_TITLE} onClick={onSaveMaskSnapshot}>
              <Save size={14} />
              <span>{SAVE_MASK_LABEL}</span>
            </button>
            <button type="button" disabled={!maskHasPaint} title={INVERT_MASK_TITLE} onClick={onInvertMask}>
              <RotateCcw size={14} />
              <span>{INVERT_LABEL}</span>
            </button>
          </>
        ) : null}
        <button
          type="button"
          className={compareEnabled && !maskMode ? 'is-active' : ''}
          disabled={!compareReady || maskMode}
          title={maskMode ? MASK_COMPARE_DISABLED_TITLE : compareReady ? COMPARE_READY_TITLE : COMPARE_NOT_READY_TITLE}
          onClick={onToggleCompare}
        >
          <PanelRight size={14} />
          <span>{COMPARE_LABEL}</span>
        </button>
        <button
          type="button"
          disabled={!hasActiveLayer || activeLayerLocked}
          title={RESET_TRANSFORM_TITLE}
          onClick={onResetActiveLayerTransform}
        >
          <RotateCw size={14} />
          <span>{RESET_LABEL}</span>
        </button>
      </div>
      {uploading ? <span><Loader2 className="is-spinning" size={14} /> {UPLOADING_LABEL}</span> : null}
    </div>
  );
}
