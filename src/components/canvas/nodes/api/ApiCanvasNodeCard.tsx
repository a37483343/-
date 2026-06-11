import { Suspense, lazy, type MouseEvent, type PointerEvent, type RefObject, type WheelEvent } from 'react';
import { CANVAS_NODE_PLUGIN_MANIFEST_VERSION, type CanvasNodePluginManifestEntry } from '../../../../canvas/nodes/pluginManifest';
import type { CanvasNodeData } from '../../../../types';
import { NodeDeleteButton } from '../shared/NodeDeleteButton';

const LazyApiSettingsPanel = lazy(() => (
  import('./ApiSettingsPanel').then((module) => ({ default: module.ApiSettingsPanel }))
));

function stopNodeWheel(event: WheelEvent<HTMLElement>) {
  event.stopPropagation();
}

interface ApiCanvasNodeCardProps {
  node: CanvasNodeData;
  selected: boolean;
  nodeRef: RefObject<HTMLDivElement | null>;
  nodePluginManifest?: CanvasNodePluginManifestEntry;
  onPointerDown: (event: PointerEvent<HTMLDivElement>, nodeId: string) => void;
  onSelect: (id: string, additive: boolean) => void;
  onDelete: (id: string) => void;
}

export function ApiCanvasNodeCard({
  node,
  selected,
  nodeRef,
  nodePluginManifest,
  onPointerDown,
  onSelect,
  onDelete,
}: ApiCanvasNodeCardProps) {
  return (
    <div
      ref={nodeRef}
      className={`free-node canvas-node api-node ${selected ? 'is-selected selected' : ''}`}
      data-testid="canvas-node-card"
      data-canvas-surface="node-card"
      data-canvas-node-status={node.status}
      data-canvas-node-plugin-version={CANVAS_NODE_PLUGIN_MANIFEST_VERSION}
      data-canvas-node-family={nodePluginManifest?.family}
      data-canvas-node-view-status={nodePluginManifest?.viewStatus}
      data-canvas-node-execution={nodePluginManifest?.execution}
      data-canvas-node-graph-executor={nodePluginManifest?.capabilities.graphExecutor ? 'true' : undefined}
      data-canvas-node-inline-action={nodePluginManifest?.capabilities.inlineAction ? 'true' : undefined}
      data-node-id={node.id}
      data-node-type={node.type}
      style={{ width: node.size.width, minHeight: node.size.height }}
      onPointerDown={(event) => onPointerDown(event, node.id)}
      onWheel={stopNodeWheel}
      onClick={(event: MouseEvent<HTMLDivElement>) => onSelect(node.id, event.shiftKey || event.ctrlKey || event.metaKey)}
    >
      <NodeDeleteButton onClick={() => onDelete(node.id)} />
      <Suspense fallback={null}>
        <LazyApiSettingsPanel />
      </Suspense>
    </div>
  );
}
