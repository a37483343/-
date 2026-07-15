import { lazy, Suspense } from 'react';
import type {
  CanvasNodePreviewViewContext,
  CanvasNodeSelectedControlsContext,
  CanvasNodeViewModule,
} from '../types';

const LazyScene3DPreview = lazy(async () => {
  const module = await import('./Scene3DNodeView');
  return {
    default: function LoadedScene3DPreview({ context }: { context: CanvasNodePreviewViewContext }) {
      return <>{module.scene3DNodeView.renderPreview?.(context)}</>;
    },
  };
});

const LazyScene3DSelectedControls = lazy(async () => {
  const module = await import('./Scene3DNodeView');
  return {
    default: function LoadedScene3DSelectedControls({ context }: { context: CanvasNodeSelectedControlsContext }) {
      return <>{module.scene3DNodeView.renderSelectedControls?.(context)}</>;
    },
  };
});

function Scene3DPreviewFallback({ previewStyle }: CanvasNodePreviewViewContext) {
  return (
    <div className="node-preview-stage scene3d-node-preview" style={previewStyle} aria-busy="true">
      <div className="scene3d-node-preview__placeholder">
        <div>
          <strong>正在加载 3D 视图</strong>
          <span>准备本机渲染器...</span>
        </div>
      </div>
    </div>
  );
}

function Scene3DControlsFallback() {
  return (
    <div className="scene3d-selected-controls" aria-busy="true">
      <div className="scene3d-selected-controls__summary">
        <strong>正在加载 3D 工具</strong>
      </div>
    </div>
  );
}

export const scene3DNodeView: CanvasNodeViewModule<'scene3d'> = {
  type: 'scene3d',
  renderPreview: (context) => (
    <Suspense fallback={<Scene3DPreviewFallback {...context} />}>
      <LazyScene3DPreview context={context} />
    </Suspense>
  ),
  renderSelectedControls: (context) => (
    <Suspense fallback={<Scene3DControlsFallback />}>
      <LazyScene3DSelectedControls context={context} />
    </Suspense>
  ),
};
