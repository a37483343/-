import { Image as ImageIcon } from 'lucide-react';
import type { CSSProperties, PointerEvent, WheelEvent } from 'react';
import { memo } from 'react';
import { uniqueAssetIds } from '../../../../canvas/features/assets/nodeAssetIds';
import { isNodeError } from '../../../../canvas/features/execution/nodeRunState';
import { getNodeDefinition } from '../../../../canvas/nodeRegistry';
import { CANVAS_NODE_PLUGIN_MANIFEST_VERSION } from '../../../../canvas/nodes/pluginManifest';
import type { CanvasNodeRenderSnapshot } from '../../../../canvas/render/canvasNodeRenderSnapshot';
import { getCanvasNodePluginView } from '../views';
import { CanvasAssetPreview } from './CanvasAssetPreview';

function compactImageSurfaceStyle(snapshot: CanvasNodeRenderSnapshot) {
  if (snapshot.compactFrame) {
    return {
      width: snapshot.compactFrame.width,
      height: snapshot.compactFrame.height,
      minHeight: snapshot.compactFrame.height,
      marginLeft: Math.max(0, snapshot.compactFrame.x - snapshot.position.x),
      '--node-title-left': '0px',
      '--node-title-max-width': `${snapshot.compactFrame.width}px`,
      '--node-delete-left': `${Math.max(8, snapshot.compactFrame.width - 36)}px`,
    } as CSSProperties;
  }

  return {
    width: snapshot.size.width,
    height: snapshot.size.height,
    minHeight: snapshot.size.height,
  } as CSSProperties;
}

function compactImagePreviewStyle(snapshot: CanvasNodeRenderSnapshot) {
  if (!snapshot.previewAspectRatio) {
    return undefined;
  }

  return {
    '--node-preview-aspect-ratio': snapshot.previewAspectRatio,
    ...(snapshot.compactFrame ? { '--node-preview-width': `${snapshot.compactFrame.width}px` } : {}),
  } as CSSProperties;
}

function stopCompactImageWheel(event: WheelEvent<HTMLElement>) {
  event.stopPropagation();
}

export const CompactImageSurfaceCard = memo(function CompactImageSurfaceCard({
  snapshot,
  inputPreviewAssetIds,
  isDragging = false,
  selected = false,
  annotationFocus = false,
  onPointerDown,
  onSelect,
  onOpenImagePreview,
}: {
  snapshot: CanvasNodeRenderSnapshot;
  inputPreviewAssetIds?: string[];
  isDragging?: boolean;
  selected?: boolean;
  annotationFocus?: boolean;
  onPointerDown: (event: PointerEvent<HTMLDivElement>, nodeId: string) => void;
  onSelect: (id: string, additive: boolean) => void;
  onOpenImagePreview: (assetId: string, title: string) => void;
}) {
  const nodePluginView = getCanvasNodePluginView(snapshot.type);
  const nodePluginManifest = nodePluginView.manifest;
  const assetIds = uniqueAssetIds([...(inputPreviewAssetIds ?? []), ...snapshot.previewAssetIds]);
  const primaryAssetId = assetIds[0] ?? snapshot.primaryAssetId;
  const hasInputPortsForType = getNodeDefinition(snapshot.type).ports.some((port) => port.direction === 'input');
  const className = [
    'free-node',
    'canvas-node',
    `free-node--${snapshot.type}`,
    snapshot.isGenerator ? 'generator-node' : '',
    snapshot.generationMode ? `generator-node--${snapshot.generationMode}` : '',
    snapshot.hasGeneratedPreviewFullBleed ? 'is-generated-preview-full-bleed' : '',
    snapshot.isImageSurfaceNode ? 'is-image-surface-node' : '',
    'is-compact-image-surface',
    selected ? 'is-selected' : '',
    annotationFocus ? 'is-annotation-focus' : '',
    isDragging ? 'is-dragging-node is-lightweight-drag-node' : '',
    snapshot.imagePreviewMode === 'hidden' ? 'is-image-preview-hidden' : '',
    snapshot.imagePreviewMode === 'collapsed' ? 'is-image-preview-collapsed' : '',
    snapshot.status === 'success' ? 'is-success' : '',
    isNodeError(snapshot.status) ? 'is-error' : '',
  ].filter(Boolean).join(' ');
  const previewClassName = [
    'node-preview-stage',
    'node-preview-stage--image',
    snapshot.isImageGenerator ? 'node-preview-stage--generated is-full-bleed' : '',
    snapshot.isImagePreview || snapshot.type === 'result' ? 'node-preview-stage--asset' : '',
  ].filter(Boolean).join(' ');

  return (
    <div
      className={className}
      data-testid="canvas-node-card"
      data-canvas-surface="node-card"
      data-canvas-node-status={snapshot.status}
      data-canvas-node-plugin-version={CANVAS_NODE_PLUGIN_MANIFEST_VERSION}
      data-canvas-node-family={nodePluginManifest?.family}
      data-canvas-node-view-status={nodePluginManifest?.viewStatus}
      data-canvas-node-execution={nodePluginManifest?.execution}
      data-canvas-node-graph-executor={nodePluginManifest?.capabilities.graphExecutor ? 'true' : undefined}
      data-canvas-node-inline-action={nodePluginManifest?.capabilities.inlineAction ? 'true' : undefined}
      data-annotation-focus={annotationFocus ? 'true' : undefined}
      data-node-id={snapshot.id}
      data-node-type={snapshot.type}
      {...(hasInputPortsForType ? { 'data-connect-target': snapshot.id } : {})}
      style={compactImageSurfaceStyle(snapshot)}
      onPointerDownCapture={annotationFocus ? (event) => onPointerDown(event, snapshot.id) : undefined}
      onPointerDown={annotationFocus ? undefined : (event) => {
        onPointerDown(event, snapshot.id);
        event.stopPropagation();
      }}
      onWheel={stopCompactImageWheel}
      onClick={(event) => onSelect(snapshot.id, event.shiftKey || event.ctrlKey || event.metaKey)}
    >
      <div className="node-media-shell">
        <div
          className={previewClassName}
          data-canvas-surface="image-preview-stage"
          data-asset-count={String(assetIds.length)}
          style={compactImagePreviewStyle(snapshot)}
        >
          {primaryAssetId ? (
            <CanvasAssetPreview assetId={primaryAssetId} alt={snapshot.title} onOpen={onOpenImagePreview} />
          ) : (
            <div className="result-image-preview">
              <div className="free-image-placeholder">
                <ImageIcon size={30} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
