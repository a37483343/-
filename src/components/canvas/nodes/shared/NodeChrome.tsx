import { Maximize2, Plus } from 'lucide-react';
import type { PointerEvent, ReactNode } from 'react';
import { sourcePortForNode } from '../../../../canvas/render/canvasNodeGeometry';
import type { CanvasEdgeHandle, CanvasNodeData } from '../../../../types';

export type NodeResizeHandle = 'right' | 'bottom' | 'corner';

function stopNodeChromeInput(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

export function NodeConnectionHandles({
  node,
  selected,
  onConnectStart,
  hideLeftHandle = false,
}: {
  node: CanvasNodeData;
  selected: boolean;
  onConnectStart: (event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: CanvasEdgeHandle) => void;
  hideLeftHandle?: boolean;
}) {
  if (!selected || !sourcePortForNode(node)) {
    return null;
  }

  return (
    <>
      {hideLeftHandle ? null : (
        <button
          className="connection-handle connection-handle--left"
          type="button"
          data-connect-source={node.id}
          data-connect-handle="left"
          title="从左侧拖拽连接下一步"
          onPointerDown={(event) => onConnectStart(event, node, 'left')}
        >
          <Plus size={18} />
        </button>
      )}
      <button
        className="connection-handle connection-handle--right"
        type="button"
        data-connect-source={node.id}
        data-connect-handle="right"
        title="从右侧拖拽连接下一步"
        onPointerDown={(event) => onConnectStart(event, node, 'right')}
      >
        <Plus size={18} />
      </button>
    </>
  );
}

export function NodeControlDock({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={`node-control-dock ${className ?? ''}`.trim()}>
      <button
        className="node-dock-expand"
        type="button"
        title="展开面板"
        onPointerDown={stopNodeChromeInput}
        onClick={(event) => event.stopPropagation()}
      >
        <Maximize2 size={13} />
      </button>
      {children}
    </div>
  );
}

export function NodeResizeHandles({
  node,
  onResizeStart,
}: {
  node: CanvasNodeData;
  onResizeStart: (event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: NodeResizeHandle) => void;
}) {
  const handles: NodeResizeHandle[] = node.type === 'image' ? ['corner'] : ['right', 'bottom', 'corner'];
  return (
    <>
      {handles.includes('right') ? (
        <button
          className="node-resize-handle node-resize-handle--right"
          type="button"
          title="横向拉伸节点"
          aria-label="横向拉伸节点"
          onPointerDown={(event) => onResizeStart(event, node, 'right')}
          onClick={(event) => event.stopPropagation()}
        />
      ) : null}
      {handles.includes('bottom') ? (
        <button
          className="node-resize-handle node-resize-handle--bottom"
          type="button"
          title="上下拉伸节点"
          aria-label="上下拉伸节点"
          onPointerDown={(event) => onResizeStart(event, node, 'bottom')}
          onClick={(event) => event.stopPropagation()}
        />
      ) : null}
      <button
        className="node-resize-handle node-resize-handle--corner"
        type="button"
        title={node.type === 'image' ? '等比缩放图片节点' : '缩放节点大小'}
        aria-label={node.type === 'image' ? '等比缩放图片节点' : '缩放节点大小'}
        onPointerDown={(event) => onResizeStart(event, node, 'corner')}
        onClick={(event) => event.stopPropagation()}
      />
    </>
  );
}
