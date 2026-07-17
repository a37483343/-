import { LockKeyhole, MessageSquareText } from 'lucide-react';
import { memo, type CSSProperties, type PointerEvent, type WheelEvent } from 'react';
import { CANVAS_NODE_PLUGIN_MANIFEST_VERSION } from '../../../../canvas/nodes/pluginManifest';
import type { CanvasEdgeHandle, CanvasNodeData } from '../../../../types';
import { NodeConnectionHandles } from '../shared';
import { getCanvasNodePluginView } from '../views';

function stopPromptWheel(event: WheelEvent<HTMLElement>) {
  event.stopPropagation();
}

export const CompactPromptCard = memo(function CompactPromptCard({
  node,
  isDragging = false,
  onPointerDown,
  onSelect,
  onConnectStart,
}: {
  node: CanvasNodeData;
  isDragging?: boolean;
  onPointerDown: (event: PointerEvent<HTMLDivElement>, nodeId: string) => void;
  onSelect: (id: string, additive: boolean) => void;
  onConnectStart: (event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: CanvasEdgeHandle) => void;
}) {
  const content = node.prompt?.trim() || node.textOutput?.trim() || '双击或选中节点后输入提示词。';
  const pluginManifest = getCanvasNodePluginView(node.type).manifest;
  const style = { width: node.size.width, minHeight: node.size.height } as CSSProperties;

  return (
    <div
      className={`free-node canvas-node free-node--${node.type} is-compact-prompt-card ${isDragging ? 'is-dragging-node is-lightweight-drag-node' : ''}`}
      data-testid="canvas-node-card"
      data-canvas-surface="node-card"
      data-canvas-node-status={node.status}
      data-canvas-node-plugin-version={CANVAS_NODE_PLUGIN_MANIFEST_VERSION}
      data-canvas-node-family={pluginManifest?.family}
      data-canvas-node-view-status={pluginManifest?.viewStatus}
      data-canvas-node-execution={pluginManifest?.execution}
      data-canvas-node-graph-executor={pluginManifest?.capabilities.graphExecutor ? 'true' : undefined}
      data-canvas-node-inline-action={pluginManifest?.capabilities.inlineAction ? 'true' : undefined}
      data-node-id={node.id}
      data-node-type={node.type}
      style={style}
      onPointerDown={(event) => {
        onPointerDown(event, node.id);
        event.stopPropagation();
      }}
      onWheel={stopPromptWheel}
      onClick={(event) => onSelect(node.id, event.shiftKey || event.ctrlKey || event.metaKey)}
    >
      <NodeConnectionHandles node={node} selected={false} hideLeftHandle onConnectStart={onConnectStart} />
      <header className="compact-prompt-card-header">
        <MessageSquareText size={14} />
        <strong>{node.title}</strong>
        <LockKeyhole size={13} aria-label="节点位置已保存" />
      </header>
      <p>{content}</p>
      <footer>{content.length} / 2000</footer>
    </div>
  );
});
