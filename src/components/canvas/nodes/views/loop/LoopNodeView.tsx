import { useState, useRef, useMemo, type ChangeEvent, type MouseEvent, type PointerEvent, type WheelEvent } from 'react';
import { ImageIcon, Loader2, Play, Repeat, Type } from 'lucide-react';
import type { CanvasNodeData } from '../../../../../types';
import { useWorkflowStore } from '../../../../../store/workflowStore';
import { PORTS } from '../../../../../canvas/nodes/ports';
import { isNodeRunning } from '../../../../../canvas/features/execution/nodeRunState';
import {
  evaluateLoopPrompt,
  splitTextIntoPromptItems,
} from '../../../../../canvas/nodes/loop/loopHelpers';
import type {
  CanvasNodePatchHandler,
  CanvasNodePreviewViewContext,
  CanvasNodeSelectedControlsContext,
  CanvasNodeViewModule,
} from '../types';

function stopPropagation(event: PointerEvent<HTMLElement> | MouseEvent<HTMLElement> | WheelEvent<HTMLElement>) {
  event.stopPropagation();
}

export function LoopNodeCardBody({
  node,
  onPatch,
  onRunNode,
}: {
  node: CanvasNodeData;
  onPatch: CanvasNodePatchHandler;
  onRunNode?: () => void;
}) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const edges = useWorkflowStore((state) => state.canvasEdges);
  const nodes = useWorkflowStore((state) => state.canvasNodes);

  const loopState = useMemo(() => ({
    count: Math.max(1, Math.min(100, Number(node.loopState?.count) || 3)),
    mode: node.loopState?.mode === 'parallel' ? ('parallel' as const) : ('serial' as const),
    enableImage: node.loopState?.enableImage ?? true,
    enablePrompt: node.loopState?.enablePrompt ?? true,
    loopStart: Math.max(1, Number(node.loopState?.loopStart) || 1),
    batchSize: Math.max(1, Math.min(100, Number(node.loopState?.batchSize) || 1)),
    variablePrompt: node.loopState?.variablePrompt ?? '',
    currentRound: node.loopState?.currentRound,
  }), [node.loopState]);

  // Upstream connected images
  const incomingImageCount = useMemo(() => {
    const incomingImageEdges = edges.filter(
      (e) => e.toNodeId === node.id && (e.toPortId === PORTS.imageIn || e.type === 'reference'),
    );
    const nodesById = new Map(nodes.map((n) => [n.id, n]));
    const assets: string[] = [];
    for (const edge of incomingImageEdges) {
      const srcNode = nodesById.get(edge.fromNodeId);
      if (srcNode) {
        const ids = [srcNode.assetId, ...(srcNode.outputAssetIds ?? [])].filter(Boolean) as string[];
        assets.push(...ids);
      }
    }
    return assets.length;
  }, [edges, nodes, node.id]);

  // Upstream connected prompts
  const incomingPromptItems = useMemo(() => {
    const incomingTextEdges = edges.filter(
      (e) => e.toNodeId === node.id && (e.toPortId === PORTS.textIn || e.type === 'prompt'),
    );
    const nodesById = new Map(nodes.map((n) => [n.id, n]));
    const items: string[] = [];
    for (const edge of incomingTextEdges) {
      const srcNode = nodesById.get(edge.fromNodeId);
      const text = srcNode?.textOutput || srcNode?.prompt || '';
      if (text.trim()) {
        items.push(...splitTextIntoPromptItems(text));
      }
    }
    return items;
  }, [edges, nodes, node.id]);

  // Downstream targets
  const downstreamTargetsCount = useMemo(() => {
    const downstreamEdges = edges.filter((e) => e.fromNodeId === node.id);
    return new Set(downstreamEdges.map((e) => e.toNodeId)).size;
  }, [edges, node.id]);

  const updateLoopState = (patch: Partial<typeof loopState>) => {
    onPatch(node.id, {
      loopState: {
        ...loopState,
        ...patch,
      },
    });
  };

  const handleInsertToken = (token: string) => {
    const textarea = textareaRef.current;
    const current = loopState.variablePrompt;
    if (!textarea) {
      updateLoopState({ variablePrompt: current + token });
      return;
    }
    const start = textarea.selectionStart ?? current.length;
    const end = textarea.selectionEnd ?? current.length;
    const next = current.slice(0, start) + token + current.slice(end);
    updateLoopState({ variablePrompt: next });
    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + token.length, start + token.length);
    }, 0);
  };

  const isRunning = isNodeRunning(node.status);

  const previewRound1 = useMemo(() => {
    return evaluateLoopPrompt(loopState, 1, incomingPromptItems);
  }, [loopState, incomingPromptItems]);

  return (
    <div
      className="loop-node-body"
      onPointerDown={stopPropagation}
      onWheel={stopPropagation}
    >
      {/* Top Configuration Card */}
      <div className="loop-node-top-section">
        <div className="loop-node-row">
          <div className="loop-count-group">
            <span className="loop-label">次数</span>
            <input
              type="number"
              className="loop-number-input"
              min={1}
              max={100}
              step={1}
              value={loopState.count}
              onChange={(e) => {
                const val = Math.max(1, Math.min(100, Number(e.target.value) || 1));
                updateLoopState({ count: val });
              }}
            />
          </div>

          <div className="loop-segmented-pill">
            <button
              type="button"
              className={`loop-seg-btn ${loopState.mode !== 'parallel' ? 'is-active' : ''}`}
              onClick={() => updateLoopState({ mode: 'serial' })}
            >
              循环
            </button>
            <button
              type="button"
              className={`loop-seg-btn ${loopState.mode === 'parallel' ? 'is-active' : ''}`}
              onClick={() => updateLoopState({ mode: 'parallel' })}
            >
              并发
            </button>
          </div>
        </div>

        <div className="loop-divider" />

        <div className="loop-channels-row">
          <button
            type="button"
            className={`loop-channel-pill ${loopState.enableImage ? 'is-active' : ''}`}
            onClick={() => updateLoopState({ enableImage: !loopState.enableImage })}
          >
            <ImageIcon size={13} /> 图片
          </button>
          <button
            type="button"
            className={`loop-channel-pill ${loopState.enablePrompt ? 'is-active' : ''}`}
            onClick={() => updateLoopState({ enablePrompt: !loopState.enablePrompt })}
          >
            <Type size={13} /> 提示词
          </button>
        </div>
      </div>

      {/* Image Slicing Panel */}
      {loopState.enableImage && (
        <div className="loop-image-panel">
          <div className="loop-node-row">
            <div className="loop-count-group">
              <span className="loop-label">起始计数</span>
              <input
                type="number"
                className="loop-number-input"
                min={1}
                max={9999}
                value={loopState.loopStart}
                onChange={(e) => {
                  const val = Math.max(1, Number(e.target.value) || 1);
                  updateLoopState({ loopStart: val });
                }}
              />
            </div>
            <div className="loop-count-group">
              <span className="loop-label">批次</span>
              <input
                type="number"
                className="loop-number-input"
                min={1}
                max={100}
                value={loopState.batchSize}
                onChange={(e) => {
                  const val = Math.max(1, Math.min(100, Number(e.target.value) || 1));
                  updateLoopState({ batchSize: val });
                }}
              />
            </div>
          </div>
          <div className="loop-image-hint">
            {incomingImageCount > 0
              ? `已连接 ${incomingImageCount} 张图片 · 每轮切片输出 ${loopState.batchSize} 张`
              : '把图片或图片组连接到左侧输入口'}
          </div>
        </div>
      )}

      {/* Prompt Configuration Panel */}
      {loopState.enablePrompt && (
        <div className="loop-prompt-panel">
          <textarea
            ref={textareaRef}
            className="loop-prompt-textarea"
            placeholder={
              incomingPromptItems.length > 0
                ? `已识别上游 ${incomingPromptItems.length} 条提示词（将按轮次轮流输出）`
                : '例如：现在生成第[计数]个卖点'
            }
            value={loopState.variablePrompt}
            onChange={(e: ChangeEvent<HTMLTextAreaElement>) => updateLoopState({ variablePrompt: e.target.value })}
            disabled={incomingPromptItems.length > 0}
          />

          <div className="loop-prompt-toolbar">
            <button
              type="button"
              className="loop-token-chip-btn"
              title="在光标处插入 [计数] 占位宏"
              onClick={() => handleInsertToken('[计数]')}
              disabled={incomingPromptItems.length > 0}
            >
              [计数]
            </button>

            <div className="loop-count-group">
              <span className="loop-label">起始</span>
              <input
                type="number"
                className="loop-number-input"
                min={1}
                max={9999}
                value={loopState.loopStart}
                onChange={(e) => {
                  const val = Math.max(1, Number(e.target.value) || 1);
                  updateLoopState({ loopStart: val });
                }}
              />
            </div>
          </div>

          {previewRound1 && (
            <div className="loop-preview-banner" title={previewRound1}>
              第 1 轮预览: {previewRound1}
            </div>
          )}
        </div>
      )}

      {/* Run / Cascade Execution Button */}
      {onRunNode && (
        <button
          type="button"
          className={`loop-action-btn ${isRunning ? 'is-running' : ''}`}
          disabled={isRunning}
          onClick={onRunNode}
        >
          {isRunning ? (
            <>
              <Loader2 size={14} className="spin-icon" />
              <span>运行中 (第 {loopState.currentRound || 1}/{loopState.count} 轮)...</span>
            </>
          ) : (
            <>
              <Play size={14} />
              <span>
                开始运行 · {loopState.count} 轮 {loopState.mode === 'parallel' ? '并发' : '循环'}
                {downstreamTargetsCount > 0 ? ` (${downstreamTargetsCount} 个下游)` : ''}
              </span>
            </>
          )}
        </button>
      )}
    </div>
  );
}

function renderLoopNodePreview({
  node,
  onPatch,
}: CanvasNodePreviewViewContext) {
  if (node.type !== 'loop') {
    return undefined;
  }
  return <LoopNodeCardBody node={node} onPatch={onPatch} />;
}

function renderLoopNodeSelectedControls({
  node,
  onPatch,
  onRunNode,
}: CanvasNodeSelectedControlsContext) {
  if (node.type !== 'loop') {
    return undefined;
  }
  return (
    <div style={{ padding: '4px 8px' }}>
      <LoopNodeCardBody node={node} onPatch={onPatch} onRunNode={onRunNode} />
    </div>
  );
}

export const loopNodeView: CanvasNodeViewModule<'loop'> = {
  type: 'loop',
  renderPreview: renderLoopNodePreview,
  renderSelectedControls: renderLoopNodeSelectedControls,
};
