import { Clipboard, Download, Loader2, Pencil, Send, Type } from 'lucide-react';
import { NodeActionButton, NodeActionToolbar } from '../../shared';
import type {
  CanvasNodePreviewViewContext,
  CanvasNodeSelectedControlsContext,
  CanvasNodeTitleActionsContext,
  CanvasNodeViewModule,
} from '../types';

function renderTextNodeTitleActions({
  onStopPointerDown,
  onCopyText,
  onFocusText,
  onDownloadText,
}: CanvasNodeTitleActionsContext) {
  return (
    <NodeActionToolbar className="text-node-actions text-node-actions--title" aria-label="Text node actions">
      <NodeActionButton title="复制文本" onPointerDown={onStopPointerDown} onClick={() => void onCopyText()}>
        <Clipboard size={13} /> 复制
      </NodeActionButton>
      <NodeActionButton title="编辑文本" onPointerDown={onStopPointerDown} onClick={onFocusText}>
        <Pencil size={13} /> 编辑
      </NodeActionButton>
      <NodeActionButton title="下载文本" onPointerDown={onStopPointerDown} onClick={onDownloadText}>
        <Download size={13} /> 下载
      </NodeActionButton>
    </NodeActionToolbar>
  );
}

function renderTextNodePreview({
  node,
  selected,
  previewStyle,
  textEditorRef,
  onPatch,
  onStopPointerDown,
}: CanvasNodePreviewViewContext) {
  if (node.type !== 'text') {
    return undefined;
  }

  const textValue = node.textOutput ?? '';
  const hasTextValue = Boolean(textValue.trim());

  return (
    <div className={`node-preview-stage node-preview-stage--text ${hasTextValue ? 'has-text' : 'is-empty'}`} style={previewStyle}>
      {selected ? (
        <textarea
          ref={textEditorRef}
          className="text-node-canvas-editor"
          value={textValue}
          placeholder="生成后可在这里编辑文字"
          aria-label="画布文本内容"
          onPointerDown={onStopPointerDown}
          onChange={(event) => onPatch(node.id, { textOutput: event.target.value })}
        />
      ) : hasTextValue ? (
        <div className="text-node-canvas-readonly">{textValue}</div>
      ) : null}
      {!hasTextValue ? (
        <span className="text-node-canvas-placeholder" aria-hidden="true">
          <Type size={34} />
        </span>
      ) : null}
    </div>
  );
}

function renderTextNodeSelectedControls({
  node,
  metaLabel,
  promptEditorRef,
  textModelPicker,
  inlineTextLoading,
  nodeRunning,
  canInlineGenerate,
  onPatch,
  onStopPointerDown,
  onRunInlineText,
}: CanvasNodeSelectedControlsContext) {
  return (
    <>
      <textarea
        ref={promptEditorRef}
        className="node-prompt-field"
        value={node.prompt ?? ''}
        placeholder={`${metaLabel} 节点内容...`}
        onPointerDown={onStopPointerDown}
        onChange={(event) => onPatch(node.id, { prompt: event.target.value })}
      />
      <div className="inline-text-toolbar">
        <span className="inline-text-mode">
          <Type size={13} />
          文本生成
        </span>
        {textModelPicker}
        <button
          className={`inline-text-submit ${inlineTextLoading || nodeRunning ? 'is-running' : ''}`}
          type="button"
          disabled={!canInlineGenerate}
          title={canInlineGenerate ? '调用所选大语言模型生成文本' : '请先填写文本、API Key、Base URL 和模型'}
          onPointerDown={onStopPointerDown}
          onClick={() => void onRunInlineText()}
        >
          {inlineTextLoading || nodeRunning ? <Loader2 className="is-spinning" size={18} /> : <Send size={18} />}
        </button>
      </div>
    </>
  );
}

export const promptNodeView: CanvasNodeViewModule<'prompt'> = {
  type: 'prompt',
  renderTitleActions: renderTextNodeTitleActions,
  renderSelectedControls: renderTextNodeSelectedControls,
};

export const textNodeView: CanvasNodeViewModule<'text'> = {
  type: 'text',
  renderTitleActions: renderTextNodeTitleActions,
  renderPreview: renderTextNodePreview,
  renderSelectedControls: renderTextNodeSelectedControls,
};
