import { Loader2, Send } from 'lucide-react';
import type { CanvasNodeViewModule } from '../types';
import { CanvasVideoModelControls } from './CanvasVideoModelControls';

export const videoPreviewNodeView: CanvasNodeViewModule<'video'> = {
  type: 'video',
  renderPreview: ({ slots }) => slots?.renderGeneratorPreview?.() ?? slots?.renderEmptyPreview?.(),
  renderSelectedControls: ({
    node,
    config,
    videoModelPicker,
    promptEditorRef,
    nodeRunning,
    canRunNode,
    runNodeTitle,
    onPatch,
    onPatchConfig,
    onStopPointerDown,
    onRunNode,
  }) => (
    <div className="video-node-controls">
      <div className="video-node-control-header">
        <span className="video-node-mode-chip">视频生成</span>
        {node.referencedAssetIds?.length ? (
          <span className="video-node-reference-count">参考 {node.referencedAssetIds.length}</span>
        ) : null}
      </div>

      <div className="video-node-prompt-shell">
        <textarea
          ref={promptEditorRef}
          className="node-prompt-field video-node-prompt"
          value={node.prompt ?? ''}
          placeholder="描述要生成的视频画面..."
          onPointerDown={onStopPointerDown}
          onChange={(event) => onPatch(node.id, { prompt: event.target.value })}
        />
      </div>

      <div className="video-node-console-toolbar">
        <div className="video-node-model-row">{videoModelPicker}</div>
        {config && onPatchConfig ? (
          <CanvasVideoModelControls
            config={config}
            compact
            onPatchConfig={onPatchConfig}
            onStopPointerDown={onStopPointerDown}
          />
        ) : null}
        <button
          className="video-node-run-button"
          type="button"
          disabled={nodeRunning || !canRunNode}
          title={!canRunNode ? runNodeTitle : '生成视频'}
          aria-label={nodeRunning ? '正在生成视频' : '生成视频'}
          onPointerDown={onStopPointerDown}
          onClick={(event) => {
            event.stopPropagation();
            onRunNode?.();
          }}
        >
          {nodeRunning ? <Loader2 className="is-spinning" size={18} /> : <Send size={18} />}
        </button>
      </div>
    </div>
  ),
};

export const videoNodeView = videoPreviewNodeView;
