import type { CSSProperties, PointerEvent, ReactNode, RefObject, WheelEvent } from 'react';
import { CANVAS_NODE_PLUGIN_MANIFEST_VERSION, type CanvasNodePluginManifestEntry } from '../../../canvas/nodes/pluginManifest';
import type { CanvasNodeData } from '../../../types';
import {
  CanvasNodeHeader,
  CanvasNodeStatusDot,
  NodeControlDock,
  NodeDeleteButton,
  NodeResizeHandles,
  type NodeResizeHandle,
} from './shared';

interface CanvasNodeCardShellProps {
  node: CanvasNodeData;
  nodeRef: RefObject<HTMLDivElement | null>;
  nodePluginManifest?: CanvasNodePluginManifestEntry;
  className: string;
  style: CSSProperties;
  hasConnectTarget: boolean;
  imagePreviewCollapsed: boolean;
  compactImageSurface: boolean;
  annotationFocus?: boolean;
  showSelectedControls: boolean;
  mediaShellStyle?: CSSProperties;
  mediaShellClassName?: string;
  headerClassName?: string;
  meta: { label: string; icon: ReactNode };
  titleActions?: ReactNode;
  floatingToolbar?: ReactNode;
  connectionHandles?: ReactNode;
  selectedControls: ReactNode;
  statusClass: string;
  statusLabel: string;
  stageTag?: string;
  templateClassName?: string;
  mediaChildren: ReactNode;
  onPointerDown: (event: PointerEvent<HTMLDivElement>, nodeId: string) => void;
  onWheel?: (event: WheelEvent<HTMLElement>) => void;
  onSelect: (id: string, additive: boolean) => void;
  onDelete: (id: string) => void;
  onPatchTitle: (title: string) => void;
  onTitlePointerDown: (event: PointerEvent<HTMLElement>) => void;
  onResizeStart: (event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: NodeResizeHandle) => void;
}

export function CanvasNodeCardShell({
  node,
  nodeRef,
  nodePluginManifest,
  className,
  style,
  hasConnectTarget,
  imagePreviewCollapsed,
  compactImageSurface,
  annotationFocus = false,
  showSelectedControls,
  mediaShellStyle,
  mediaShellClassName,
  headerClassName,
  meta,
  titleActions,
  floatingToolbar,
  connectionHandles,
  selectedControls,
  statusClass,
  statusLabel,
  stageTag,
  templateClassName,
  mediaChildren,
  onPointerDown,
  onWheel,
  onSelect,
  onDelete,
  onPatchTitle,
  onTitlePointerDown,
  onResizeStart,
}: CanvasNodeCardShellProps) {
  const showNodeChrome = !compactImageSurface && !annotationFocus;
  const showResizeHandles = node.type === 'text' && !imagePreviewCollapsed && !annotationFocus;
  const showGenerationActivity = node.type === 'model-call' &&
    (node.status === 'running' || node.status === 'generating');

  return (
    <div
      ref={nodeRef}
      className={[className, templateClassName, `canvas-node--status-${node.status || 'idle'}`].filter(Boolean).join(' ')}
      data-testid="canvas-node-card"
      data-canvas-surface="node-card"
      data-canvas-node-status={node.status}
      data-canvas-node-plugin-version={CANVAS_NODE_PLUGIN_MANIFEST_VERSION}
      data-canvas-node-family={nodePluginManifest?.family}
      data-canvas-node-view-status={nodePluginManifest?.viewStatus}
      data-canvas-node-execution={nodePluginManifest?.execution}
      data-canvas-node-graph-executor={nodePluginManifest?.capabilities.graphExecutor ? 'true' : undefined}
      data-canvas-node-inline-action={nodePluginManifest?.capabilities.inlineAction ? 'true' : undefined}
      data-annotation-focus={annotationFocus ? 'true' : undefined}
      data-node-id={node.id}
      data-node-type={node.type}
      data-canvas-template-kind={node.workflowTemplate?.kind}
      data-canvas-template-id={node.workflowTemplate?.id}
      data-canvas-template-step={node.workflowTemplate?.stepIndex}
      {...(hasConnectTarget ? { 'data-connect-target': node.id } : {})}
      style={style}
      onPointerDownCapture={annotationFocus ? (event) => onPointerDown(event, node.id) : undefined}
      onPointerDown={annotationFocus ? undefined : (event) => {
        onPointerDown(event, node.id);
        event.stopPropagation();
      }}
      onWheel={onWheel}
      onClick={(event) => onSelect(node.id, event.shiftKey || event.ctrlKey || event.metaKey)}
    >
      {showNodeChrome ? <NodeDeleteButton onClick={() => onDelete(node.id)} /> : null}
      {showResizeHandles ? <NodeResizeHandles node={node} onResizeStart={onResizeStart} /> : null}
      {floatingToolbar}
      {annotationFocus ? null : connectionHandles}
      {showGenerationActivity ? <span className="canvas-node-generation-activity" aria-hidden="true" /> : null}

      {showNodeChrome ? (
        <CanvasNodeHeader
          className={headerClassName}
          icon={meta.icon}
          typeLabel={meta.label}
          title={node.title}
          titleAriaLabel="节点名称"
          statusClass={statusClass}
          statusLabel={statusLabel}
          stageTag={stageTag}
          onTitlePointerDown={onTitlePointerDown}
          onTitleChange={onPatchTitle}
          actions={titleActions}
        />
      ) : null}

      <div className={mediaShellClassName} style={mediaShellStyle}>
        {mediaChildren}
      </div>

      {showSelectedControls && !annotationFocus ? (
        <>
          <NodeControlDock className={headerClassName ? 'ecommerce-poster-control-dock' : undefined}>
            {selectedControls}
          </NodeControlDock>

          <div className={`canvas-node-footer canvas-node-footer--${statusClass}`}>
            <CanvasNodeStatusDot statusClass={statusClass} />
            <span>{statusLabel}</span>
            <span>{meta.label}</span>
          </div>
        </>
      ) : null}
    </div>
  );
}
