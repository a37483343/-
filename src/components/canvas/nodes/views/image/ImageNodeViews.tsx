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
        placeholder="濉啓杩欏紶鍥剧墖鐨勮鑹层€佸満鏅€侀鏍硷紝鎴栦綔涓哄弬鑰冨浘鐨勮鏄?.."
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
