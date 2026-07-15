import { lazy, Suspense, useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Clapperboard, Maximize2, X } from 'lucide-react';
import type { CanvasNodeData } from '../../../../../types';
import { CanvasButton, CanvasIconButton } from '../../../ui';
import type { ShotblockWorkspaceSnapshot } from '../../../../../features/shotblock/ShotblockWorkspace';
import type {
  CanvasNodePatchHandler,
  CanvasNodePreviewViewContext,
  CanvasNodeSelectedControlsContext,
  CanvasNodeViewModule,
} from '../types';

const LazyShotblockWorkspace = lazy(() => import('../../../../../features/shotblock/ShotblockWorkspace'));

function applyWorkspaceSnapshot(
  node: CanvasNodeData,
  onPatch: CanvasNodePatchHandler,
  snapshot: ShotblockWorkspaceSnapshot,
) {
  const { summary } = snapshot;
  onPatch(node.id, {
    shotblockState: {
      storageScopeId: node.id,
      ...summary,
      updatedAt: new Date().toISOString(),
    },
    textOutput: snapshot.promptBundle.trim() || snapshot.shotListJson,
    status: summary.shotCount > 0 ? 'success' : 'idle',
    error: undefined,
  }, { undo: false });
}

function ShotblockWorkspaceModal({
  node,
  onClose,
  onPatch,
}: {
  node: CanvasNodeData;
  onClose: () => void;
  onPatch: CanvasNodePatchHandler;
}) {
  const handleSnapshot = useCallback((snapshot: ShotblockWorkspaceSnapshot) => {
    applyWorkspaceSnapshot(node, onPatch, snapshot);
  }, [node, onPatch]);

  if (typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      className="shotblock-workspace-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Shotblock 3D storyboard workspace"
      onPointerDown={(event) => event.stopPropagation()}
      onWheel={(event) => event.stopPropagation()}
    >
      <header className="shotblock-workspace-overlay__bar">
        <span>
          <Clapperboard size={16} />
          Shotblock 3D storyboard
        </span>
        <CanvasIconButton
          aria-label="Close Shotblock workspace"
          title="Close workspace"
          onClick={onClose}
        >
          <X size={17} />
        </CanvasIconButton>
      </header>
      <Suspense fallback={(
        <div className="shotblock-workspace-loading" role="status">
          Loading Shotblock workspace...
        </div>
      )}>
        <LazyShotblockWorkspace scopeId={node.id} onSnapshot={handleSnapshot} />
      </Suspense>
    </div>,
    document.body,
  );
}

function ShotblockNodePreview({
  node,
  previewStyle,
  onPatch,
  onStopPointerDown,
}: CanvasNodePreviewViewContext) {
  const [open, setOpen] = useState(false);
  const summary = node.shotblockState;

  return (
    <div className="node-preview-stage shotblock-node-preview" style={previewStyle}>
      <div className="shotblock-node-preview__stage" aria-hidden="true">
        <span className="shotblock-node-preview__grid" />
        <span className="shotblock-node-preview__axis" />
        <span className="shotblock-node-preview__actor shotblock-node-preview__actor--a" />
        <span className="shotblock-node-preview__actor shotblock-node-preview__actor--b" />
        <span className="shotblock-node-preview__camera">
          <Camera size={19} />
        </span>
        <span className="shotblock-node-preview__frame" />
      </div>
      <div className="shotblock-node-preview__footer">
        <div>
          <strong>{summary?.projectName || 'Untitled Shotblock project'}</strong>
          <span>
            {summary
              ? `${summary.actorCount} actors / ${summary.cameraCount} cameras / ${summary.shotCount} shots`
              : '3D blocking, lens planning, continuity and animatics'}
          </span>
        </div>
        <CanvasButton
          type="button"
          variant="primary"
          icon={<Maximize2 size={15} />}
          label="Open"
          onPointerDown={onStopPointerDown}
          onClick={(event) => {
            event.stopPropagation();
            setOpen(true);
          }}
        />
      </div>
      {open ? (
        <ShotblockWorkspaceModal node={node} onClose={() => setOpen(false)} onPatch={onPatch} />
      ) : null}
    </div>
  );
}

function ShotblockSelectedControls({
  node,
  onPatch,
  onStopPointerDown,
}: CanvasNodeSelectedControlsContext) {
  const [open, setOpen] = useState(false);
  const summary = node.shotblockState;

  return (
    <div className="shotblock-selected-controls" onPointerDown={onStopPointerDown}>
      <div>
        <strong>{summary?.sceneName || 'Full Shotblock workspace'}</strong>
        <span>
          {summary
            ? `${summary.aspectId} / ${summary.targetModel} / ${summary.shotCount} storyboard shots`
            : 'Your scene autosaves inside this canvas node.'}
        </span>
      </div>
      <CanvasButton
        type="button"
        variant="primary"
        icon={<Clapperboard size={15} />}
        label="Open Shotblock"
        onClick={() => setOpen(true)}
      />
      {open ? (
        <ShotblockWorkspaceModal node={node} onClose={() => setOpen(false)} onPatch={onPatch} />
      ) : null}
    </div>
  );
}

export const shotblockNodeView: CanvasNodeViewModule<'shotblock'> = {
  type: 'shotblock',
  renderPreview: (context) => <ShotblockNodePreview {...context} />,
  renderSelectedControls: (context) => <ShotblockSelectedControls {...context} />,
};
