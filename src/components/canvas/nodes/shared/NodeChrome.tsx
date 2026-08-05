import { Maximize2, Minimize2, Plus } from 'lucide-react';
import { useState, type PointerEvent, type ReactNode } from 'react';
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
  showBottomRightHandle = false,
}: {
  node: CanvasNodeData;
  selected: boolean;
  onConnectStart: (event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: CanvasEdgeHandle) => void;
  hideLeftHandle?: boolean;
  showBottomRightHandle?: boolean;
}) {
  if (!sourcePortForNode(node)) {
    return null;
  }

  return (
    <>
      {hideLeftHandle ? null : (
        <button
          className={`connection-handle connection-handle--left ${selected ? 'is-selected-handle' : 'is-passive-handle'}`}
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
        className={`connection-handle connection-handle--right ${selected ? 'is-selected-handle' : 'is-passive-handle'}`}
        type="button"
        data-connect-source={node.id}
        data-connect-handle="right"
        title="从右侧拖拽连接下一步"
        onPointerDown={(event) => onConnectStart(event, node, 'right')}
      >
        <Plus size={18} />
      </button>
      {showBottomRightHandle ? (
        <button
          className={`connection-handle connection-handle--bottom-right ${selected ? 'is-selected-handle' : 'is-passive-handle'}`}
          type="button"
          data-connect-source={node.id}
          data-connect-handle="bottom-right"
          title="从右下端口拖拽创建结果分支"
          onPointerDown={(event) => onConnectStart(event, node, 'bottom-right')}
        >
          <Plus size={18} />
        </button>
      ) : null}
    </>
  );
}

export function NodeControlDock({ children, className }: { children: ReactNode; className?: string }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className={`node-control-dock ${className ?? ''} ${expanded ? 'is-expanded' : ''}`.trim()}>
      <button
        className="node-dock-expand"
        type="button"
        title={expanded ? '收起面板' : '展开面板'}
        aria-label={expanded ? '收起面板' : '展开面板'}
        aria-expanded={expanded}
        onPointerDown={stopNodeChromeInput}
        onClick={(event) => {
          event.stopPropagation();
          setExpanded((current) => !current);
        }}
      >
        {expanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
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
  const handles: NodeResizeHandle[] = ['right', 'bottom', 'corner'];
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
        title="缩放节点大小"
        aria-label="缩放节点大小"
        onPointerDown={(event) => onResizeStart(event, node, 'corner')}
        onClick={(event) => event.stopPropagation()}
      />
    </>
  );
}
