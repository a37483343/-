import { NodeModeChips } from '../../shared';
import type { CanvasNodeSelectedControlsContext, CanvasNodeViewModule } from '../types';

function renderImageResultSelectedControls({
  node,
  onPatch,
  onStopPointerDown,
  onNextPhase,
}: CanvasNodeSelectedControlsContext) {
  return (
    <>
      <NodeModeChips
        nodeType={node.type}
        onNextPhase={onNextPhase}
        onStopPointerDown={onStopPointerDown}
      />
      <textarea
        className="node-prompt-field"
        value={node.prompt ?? ''}
        placeholder="填写这张图片的角色、场景、风格，或作为参考图的说明..."
        onPointerDown={onStopPointerDown}
        onChange={(event) => onPatch(node.id, { prompt: event.target.value })}
      />
    </>
  );
}

export const imagePreviewNodeView: CanvasNodeViewModule<'image'> = {
  type: 'image',
  renderPreview: ({ slots }) => slots?.renderImagePreview?.(),
  renderFloatingToolbar: ({ selected, isDragging, slots }) => (
    selected && !isDragging ? slots?.renderImagePreviewToolbar?.() : undefined
  ),
};

export const smartLayerNodeView: CanvasNodeViewModule<'smart-layer'> = {
  type: 'smart-layer',
  renderPreview: ({ slots }) => slots?.renderImagePreview?.(),
  renderFloatingToolbar: ({ selected, isDragging, slots }) => (
    selected && !isDragging ? slots?.renderImagePreviewToolbar?.() : undefined
  ),
};

export const imageResultNodeView: CanvasNodeViewModule<'result'> = {
  type: 'result',
  renderPreview: ({ slots }) => slots?.renderResultPreview?.(),
  renderSelectedControls: renderImageResultSelectedControls,
};

export const imageGeneratorNodeView: CanvasNodeViewModule<'generator'> = {
  type: 'generator',
  renderPreview: ({ slots }) => slots?.renderGeneratorPreview?.(),
  renderSelectedControls: ({ slots }) => slots?.renderGeneratorControls?.(),
};

export const modelCallNodeView: CanvasNodeViewModule<'model-call'> = {
  type: 'model-call',
  renderPreview: ({ slots }) => slots?.renderGeneratorPreview?.(),
  renderSelectedControls: ({ slots }) => slots?.renderGeneratorControls?.(),
};
