import { Image as ImageIcon, LockKeyhole, Plus, Sparkles } from 'lucide-react';
import { memo, type CSSProperties, type PointerEvent, type WheelEvent } from 'react';
import { getNodeDefinition } from '../../../../canvas/nodeRegistry';
import { CANVAS_NODE_PLUGIN_MANIFEST_VERSION } from '../../../../canvas/nodes/pluginManifest';
import type { CanvasEdgeHandle, CanvasNodeData } from '../../../../types';
import { CanvasAssetPreview } from '../image-preview/CanvasAssetPreview';
import { NodeConnectionHandles } from '../shared';
import { getCanvasNodePluginView } from '../views';

function stopGeneratorWheel(event: WheelEvent<HTMLElement>) {
  event.stopPropagation();
}

export const CompactGeneratorConfigCard = memo(function CompactGeneratorConfigCard({
  node,
  referenceAssetIds = [],
  showReferenceInputHandle = false,
  showPromptInputHandle = false,
  isDragging = false,
  onPointerDown,
  onSelect,
  onConnectStart,
}: {
  node: CanvasNodeData;
  referenceAssetIds?: string[];
  showReferenceInputHandle?: boolean;
  showPromptInputHandle?: boolean;
  isDragging?: boolean;
  onPointerDown: (event: PointerEvent<HTMLDivElement>, nodeId: string) => void;
  onSelect: (id: string, additive: boolean) => void;
  onConnectStart: (event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: CanvasEdgeHandle) => void;
}) {
  const config = node.generationConfig;
  const latestHistory = node.generationHistory?.[0];
  const providerLabel = latestHistory?.providerLabel || config?.providerId || '请选择服务';
  const modelLabel = latestHistory?.model || config?.model || '默认模型';
  const pluginManifest = getCanvasNodePluginView(node.type).manifest;
  const referenceAssetId = referenceAssetIds[0] ?? node.referencedAssetIds?.[0];
  const hasInputPorts = getNodeDefinition(node.type).ports.some((port) => port.direction === 'input');
  const cardStyle = {
    width: node.size.width,
    minHeight: node.size.height,
  } as CSSProperties;

  return (
    <div
      className={[
        'free-node',
        'canvas-node',
        `free-node--${node.type}`,
        'generator-node',
        'generator-node--image',
        'is-compact-generator-config',
        node.size.height < 280 ? 'has-mid-generator-ports' : 'has-lower-generator-output',
        node.status === 'success' ? 'is-success' : '',
        isDragging ? 'is-dragging-node is-lightweight-drag-node' : '',
      ].filter(Boolean).join(' ')}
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
      {...(hasInputPorts ? { 'data-connect-target': node.id } : {})}
      style={cardStyle}
      onPointerDown={(event) => {
        onPointerDown(event, node.id);
        event.stopPropagation();
      }}
      onWheel={stopGeneratorWheel}
      onClick={(event) => onSelect(node.id, event.shiftKey || event.ctrlKey || event.metaKey)}
    >
      <NodeConnectionHandles
        node={node}
        selected={false}
        hideLeftHandle={!showReferenceInputHandle}
        onConnectStart={onConnectStart}
      />
      {showPromptInputHandle ? (
        <span
          className="connection-handle connection-handle--prompt-input is-passive-handle"
          aria-hidden="true"
        />
      ) : null}

      <header className="compact-generator-card-header">
        <span><Sparkles size={14} /></span>
        <strong>{node.title}</strong>
        <LockKeyhole size={13} aria-label="节点位置已保存" />
      </header>

      <div className="compact-generator-card-body">
        <div className="compact-generator-field">
          <span>提供方</span>
          <strong>{providerLabel}</strong>
        </div>
        <div className="compact-generator-field">
          <span>模型</span>
          <strong>{modelLabel}</strong>
        </div>
        <div className="compact-generator-field">
          <span>尺寸</span>
          <strong>
            {config?.targetDimensions
              ? `${config.targetDimensions.width} × ${config.targetDimensions.height} (${config.aspectRatio})`
              : `${config?.imageSize ?? '默认'} · ${config?.aspectRatio ?? '自动'}`}
          </strong>
        </div>
        <div className="compact-generator-field is-connected-field">
          <span>提示词</span>
          <strong><i /> {node.prompt?.trim() ? '已连接' : '待输入'}</strong>
        </div>
        <div className="compact-generator-reference">
          <span>参考图</span>
          <div>
            {referenceAssetId ? (
              <CanvasAssetPreview assetId={referenceAssetId} alt={`${node.title} 参考图`} renderMode="preview" />
            ) : (
              <ImageIcon size={16} />
            )}
          </div>
          <button type="button" tabIndex={-1} aria-hidden="true"><Plus size={15} /></button>
        </div>
      </div>
    </div>
  );
});
