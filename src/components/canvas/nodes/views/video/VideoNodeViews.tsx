import { Loader2, Play } from 'lucide-react';
import { createDefaultVideoGenerationConfig } from '../../../../../store/workflow/workflowDefaults';
import type { CanvasNodeSelectedControlsContext, CanvasNodeViewModule } from '../types';
import { CanvasSeedanceVideoControls } from './CanvasSeedanceVideoControls';

function renderVideoNodeSelectedControls({
  node,
  config,
  videoModelPicker,
  nodeRunning,
  canRunNode,
  runNodeTitle,
  onPatch,
  onPatchConfig,
  onRunNode,
  onStopPointerDown,
}: CanvasNodeSelectedControlsContext) {
  const videoConfig = config && config.mode === 'video'
    ? config
    : createDefaultVideoGenerationConfig();

  function patchVideoConfig(patch: Partial<typeof videoConfig>) {
    const nextConfig = {
      ...videoConfig,
      ...patch,
      mode: 'video' as const,
    };
    if (onPatchConfig && config?.mode === 'video') {
      onPatchConfig(patch);
      return;
    }
    onPatch(node.id, { generationConfig: nextConfig });
  }

  return (
    <div className="video-node-controls" onPointerDown={onStopPointerDown}>
      <div className="video-node-prompt-shell">
        <textarea
          className="node-prompt-field video-node-prompt"
          value={node.prompt ?? ''}
          placeholder="输入 Seedance2.0 视频提示词，或连接文本/图片节点作为输入..."
          onChange={(event) => onPatch(node.id, { prompt: event.target.value })}
        />
      </div>
      {videoModelPicker ? (
        <div className="video-node-model-row">
          {videoModelPicker}
        </div>
      ) : null}
      <CanvasSeedanceVideoControls
        compact
        config={videoConfig}
        onPatchConfig={patchVideoConfig}
        onStopPointerDown={onStopPointerDown}
      />
      <button
        className="video-node-run-button"
        type="button"
        disabled={!canRunNode || nodeRunning}
        title={runNodeTitle}
        onClick={() => onRunNode?.()}
      >
        {nodeRunning ? <Loader2 className="is-spinning" size={15} /> : <Play size={15} />}
        {nodeRunning ? '生成中...' : runNodeTitle || '生成视频'}
      </button>
    </div>
  );
}

export const videoPreviewNodeView: CanvasNodeViewModule<'video'> = {
  type: 'video',
  renderPreview: ({ slots }) => slots?.renderGeneratorPreview?.() ?? slots?.renderEmptyPreview?.(),
  renderSelectedControls: renderVideoNodeSelectedControls,
};

export const videoNodeView = videoPreviewNodeView;
