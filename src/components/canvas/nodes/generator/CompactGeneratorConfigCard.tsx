import {
  ChevronRight,
  Image as ImageIcon,
  LockKeyhole,
  MessageSquareText,
  Plus,
  Sparkles,
} from 'lucide-react';
import { memo, type CSSProperties, type PointerEvent, type WheelEvent } from 'react';
import { getNodeDefinition } from '../../../../canvas/nodeRegistry';
import { CANVAS_NODE_PLUGIN_MANIFEST_VERSION } from '../../../../canvas/nodes/pluginManifest';
import { aspectRatioCssValue, compactGeneratorConfigSize } from '../../../../canvas/render/canvasNodeGeometry';
import type { CanvasEdgeHandle, CanvasNodeData } from '../../../../types';
import { CanvasAssetPreview } from '../image-preview/CanvasAssetPreview';
import { NodeConnectionHandles } from '../shared';
import { getCanvasNodePluginView } from '../views';

function stopGeneratorWheel(event: WheelEvent<HTMLElement>) {
  event.stopPropagation();
}

function compactGeneratorStatus(node: CanvasNodeData, ready: boolean) {
  if (node.status === 'running' || node.status === 'generating') {
    return { tone: 'running', label: '生成中' } as const;
  }
  if (node.status === 'error') {
    return { tone: 'error', label: '需处理' } as const;
  }
  if (node.status === 'success') {
    return { tone: 'success', label: '已完成' } as const;
  }
  return ready
    ? { tone: 'ready', label: '已就绪' } as const
    : { tone: 'missing', label: '待补充' } as const;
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
  const hasLongModelLabel = modelLabel.length > 22;
  const pluginManifest = getCanvasNodePluginView(node.type).manifest;
  const isRunning = node.status === 'running' || node.status === 'generating';
  const uniqueReferenceAssetIds = Array.from(new Set([
    ...referenceAssetIds,
    ...(node.referencedAssetIds ?? []),
  ]));
  const referenceAssetId = uniqueReferenceAssetIds[0];
  const referenceCount = uniqueReferenceAssetIds.length;
  const hasPromptInput = Boolean(node.prompt?.trim() || showPromptInputHandle);
  const status = compactGeneratorStatus(node, hasPromptInput);
  const outputAssetId = node.outputAssetIds?.[0] ?? latestHistory?.assetId;
  const outputAspectRatio = config?.aspectRatio ?? latestHistory?.aspectRatio ?? '自动';
  const outputAspectRatioStyle = aspectRatioCssValue(outputAspectRatio) ?? '1 / 1';
  const outputPreviewLabel = outputAssetId && isRunning ? '上次结果' : '输出预览';
  const progressLabel = isRunning
    ? '模型生成中'
    : node.status === 'error'
      ? '生成失败'
      : node.status === 'success'
        ? '生成完成'
        : hasPromptInput
          ? '准备就绪'
          : '等待提示词';
  const actionLabel = isRunning
    ? '查看进度'
    : node.status === 'error'
      ? '检查配置'
      : node.status === 'success'
        ? '查看结果'
        : '完整设置';
  const hasInputPorts = getNodeDefinition(node.type).ports.some((port) => port.direction === 'input');
  const compactSize = compactGeneratorConfigSize(node);
  const cardStyle = {
    width: compactSize.width,
    height: compactSize.height,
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
        `is-status-${status.tone}`,
        hasPromptInput ? 'has-prompt-input' : 'is-missing-prompt-input',
        referenceCount ? 'has-reference-input' : 'is-missing-reference-input',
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
        <span className="compact-generator-card-icon" aria-hidden="true"><Sparkles size={16} /></span>
        <span className="compact-generator-card-title">
          <strong>{node.title}</strong>
          <small>图像生成</small>
        </span>
        <span className={`compact-generator-card-status is-${status.tone}`}>
          <i aria-hidden="true" />
          {status.label}
        </span>
        <LockKeyhole className="compact-generator-card-lock" size={13} aria-label="节点位置已保存" />
      </header>

      <div className="compact-generator-card-body">
        <section className="compact-generator-overview" aria-label="生成模型与输出预览">
          <div className="compact-generator-overview-main">
            <span
              className={`compact-generator-model-copy ${hasLongModelLabel ? 'is-long-label' : ''}`}
              aria-label={`服务与模型：${providerLabel}，${modelLabel}`}
            >
              <small>服务与模型</small>
              <strong title={modelLabel}>{modelLabel}</strong>
              <span title={providerLabel}>{providerLabel}</span>
            </span>
            <span className="compact-generator-parameter-chips" aria-label="输出参数">
              <span>{config?.imageSize ?? '默认'}</span>
              <span>{config?.aspectRatio ?? '自动'}</span>
              <span>{config?.count ?? 1} 张</span>
            </span>
          </div>

          <aside className={`compact-generator-output-preview is-${status.tone}`} aria-label={outputPreviewLabel}>
            <span
              className="compact-generator-output-frame"
              style={{ aspectRatio: outputAspectRatioStyle }}
            >
              {outputAssetId ? (
                <CanvasAssetPreview assetId={outputAssetId} alt={`${node.title} ${outputPreviewLabel}`} renderMode="preview" />
              ) : (
                <span className="compact-generator-output-placeholder">
                  <ImageIcon size={16} aria-hidden="true" />
                  <small>{isRunning ? '生成中' : node.status === 'error' ? '暂无结果' : '等待生成'}</small>
                </span>
              )}
              {isRunning ? <i className="compact-generator-output-running-dot" aria-hidden="true" /> : null}
            </span>
            <small className="compact-generator-output-caption">
              {outputPreviewLabel} · {outputAspectRatio}
            </small>
          </aside>
        </section>

        <section className="compact-generator-input-list" aria-label="节点输入状态">
          <div className={`compact-generator-input-row is-prompt ${hasPromptInput ? 'is-ready' : 'is-missing'}`}>
            <span className="compact-generator-input-icon" aria-hidden="true">
              <MessageSquareText size={15} />
            </span>
            <span className="compact-generator-input-copy">
              <small>提示词</small>
              <strong>{hasPromptInput ? '已连接输入' : '等待提示词'}</strong>
            </span>
            <span className="compact-generator-input-state">
              <i aria-hidden="true" />
              {hasPromptInput ? '就绪' : '必填'}
            </span>
          </div>

          <div className={`compact-generator-input-row is-reference ${referenceCount ? 'is-ready' : 'is-optional'}`}>
            <span className="compact-generator-input-icon" aria-hidden="true">
              <ImageIcon size={15} />
            </span>
            <span className="compact-generator-input-copy">
              <small>参考图</small>
              <strong>{referenceCount ? `${referenceCount} 张已连接` : '可选输入'}</strong>
            </span>
            {referenceAssetId ? (
              <span className="compact-generator-reference-preview">
                <CanvasAssetPreview assetId={referenceAssetId} alt={`${node.title} 参考图`} renderMode="preview" />
                {referenceCount > 1 ? <small>+{referenceCount - 1}</small> : null}
              </span>
            ) : (
              <button
                className="compact-generator-reference-add"
                type="button"
                aria-label="选择节点并添加参考图"
                title="选择节点后添加参考图"
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  onSelect(node.id, false);
                }}
              >
                <Plus size={14} />
                <span>添加</span>
              </button>
            )}
          </div>
        </section>
      </div>

      <footer className="compact-generator-card-footer" aria-live="polite">
        <span className="compact-generator-progress-copy" title={node.status === 'error' ? node.error : undefined}>
          <span className={`compact-generator-progress-label is-${status.tone}`}>
            <i aria-hidden="true" />
            {progressLabel}
          </span>
          <span
            className={`compact-generator-progress-track is-${status.tone}`}
            role={isRunning ? 'progressbar' : undefined}
            aria-label={isRunning ? `${node.title} 生成进度` : undefined}
            aria-valuetext={isRunning ? progressLabel : undefined}
            aria-hidden={isRunning ? undefined : true}
          >
            <i />
          </span>
        </span>
        <button
          className="compact-generator-progress-action"
          type="button"
          aria-label={`${actionLabel}：${node.title}`}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            onSelect(node.id, false);
          }}
        >
          <span>{actionLabel}</span>
          <ChevronRight size={13} aria-hidden="true" />
        </button>
      </footer>
      {isRunning ? (
        <span className="canvas-node-generation-activity" aria-hidden="true" />
      ) : null}
    </div>
  );
});
