import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceBetween,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceBetween,
  Download,
  Eye,
  EyeOff,
  Layers3,
  Loader2,
  Map as MapIcon,
  Maximize2,
  Minus,
  Play,
  Plus,
  Trash2,
  WandSparkles,
} from 'lucide-react';
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, MouseEvent, ReactNode } from 'react';
import type { CanvasNodeType, CanvasPanMode, CanvasPrefs } from '../../types';
import { useCanvasRenderDiagnostics } from '../../canvas/hooks/useCanvasRenderDiagnostics';
import { CanvasButton, CanvasIconButton, CanvasPanel } from './ui';
import { CanvasPanSettingsControl } from './CanvasPanSettingsControl';
import { CanvasViewportUtilityBar } from './CanvasViewportUtilityBar';

type AlignMode = 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom' | 'distributeX' | 'distributeY' | 'grid';

export interface CanvasMinimapNodeItem {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CanvasMinimapEdgeItem {
  id: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
}

export interface CanvasSelectedNodeSummary {
  id: string;
  title: string;
  type: CanvasNodeType;
}

interface CanvasHudProps {
  nodeCount: number;
  edgeCount: number;
  zoom: number;
  canvasPrefs: CanvasPrefs;
  canvasPanMode: CanvasPanMode;
  spacePanActive: boolean;
  selectedNodes: CanvasSelectedNodeSummary[];
  selectedNodeIds: string[];
  selectedImageGeneratorCount: number;
  selectedImageGeneratorRunningCount: number;
  selectedImagePreviewCount: number;
  selectedImagePreviewCanRetouch: boolean;
  selectedImagePreviewCanDownload: boolean;
  selectedHiddenImagePreviewCount: number;
  selectedCollapsedImagePreviewCount: number;
  selectedEdgeId?: string;
  getNodeTypeLabel: (type: CanvasNodeType) => string;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onResetViewport: () => void;
  onUpdateCanvasPrefs: (patch: Partial<CanvasPrefs>) => void;
  onCanvasPanModeChange: (mode: CanvasPanMode) => void;
  onDeleteSelected: () => void;
  onRunSelectedGenerators: (nodeIds: string[]) => void;
  onAlignSelectedNodes: (mode: AlignMode) => void;
  onOpenSelectedImagePreviewEdit: () => void;
  onDownloadSelectedImagePreview: () => void;
  onHideSelectedImagePreviews: () => void;
  onCollapseSelectedImagePreviews: () => void;
  onRestoreSelectedImagePreviews: () => void;
  onUndoCanvas: () => void;
  onCopySelection: () => void;
}

function AlignmentButton({
  title,
  disabled,
  onClick,
  children,
}: {
  title: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <CanvasIconButton
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={onClick}
    >
      {children}
    </CanvasIconButton>
  );
}

export const CanvasHud = memo(function CanvasHud({
  nodeCount,
  edgeCount,
  zoom,
  canvasPrefs,
  canvasPanMode,
  spacePanActive,
  selectedNodes,
  selectedNodeIds,
  selectedImageGeneratorCount,
  selectedImageGeneratorRunningCount,
  selectedImagePreviewCount,
  selectedImagePreviewCanRetouch,
  selectedImagePreviewCanDownload,
  selectedHiddenImagePreviewCount,
  selectedCollapsedImagePreviewCount,
  selectedEdgeId,
  getNodeTypeLabel,
  onZoomOut,
  onZoomIn,
  onResetViewport,
  onUpdateCanvasPrefs,
  onCanvasPanModeChange,
  onDeleteSelected,
  onRunSelectedGenerators,
  onAlignSelectedNodes,
  onOpenSelectedImagePreviewEdit,
  onDownloadSelectedImagePreview,
  onHideSelectedImagePreviews,
  onCollapseSelectedImagePreviews,
  onRestoreSelectedImagePreviews,
  onUndoCanvas,
  onCopySelection,
}: CanvasHudProps) {
  useCanvasRenderDiagnostics('CanvasHud', {
    nodeCount,
    edgeCount,
    selectedNodes: selectedNodes.length,
  });
  // A single image generator already exposes its actions below the node. Multi-selection
  // still needs the shared HUD for alignment, even when generators are part of the set.
  const singleSelectedResult = selectedNodes.length === 1 && selectedNodes[0]?.type === 'result';
  const showSelectedNodeMini = !singleSelectedResult && (
    selectedNodes.length > 1 ||
    (selectedImageGeneratorCount === 0 && selectedImagePreviewCount > 0)
  );
  const [hintExpanded, setHintExpanded] = useState(false);
  const selectedImageGeneratorsRunning = selectedImageGeneratorRunningCount > 0;
  const selectedImagePreviewsCompactCount = selectedHiddenImagePreviewCount + selectedCollapsedImagePreviewCount;
  const spacePanModeEnabled = canvasPanMode === 'space-left';
  const shortcutHint = spacePanModeEnabled
    ? '左键框选 / 按住 Space + 左键移动画布 / 滚轮缩放 / 右键菜单 / Delete 删除 / Ctrl+C 复制 / Ctrl+V 粘贴 / Ctrl+Z 撤回'
    : '左键框选 / 滚轮缩放 / 鼠标滚轮移动画布 / 右键菜单 / Delete 删除 / Ctrl+C 复制 / Ctrl+V 粘贴 / Ctrl+Z 撤回';

  useEffect(() => {
    if (!hintExpanded) {
      return undefined;
    }

    const collapseHintOutside = (event: PointerEvent) => {
      const target = event.target;
      const targetElement = target instanceof Element ? target : target instanceof Node ? target.parentElement : null;

      if (targetElement?.closest('.canvas-hint')) {
        return;
      }

      setHintExpanded(false);
    };

    window.addEventListener('pointerdown', collapseHintOutside, true);

    return () => {
      window.removeEventListener('pointerdown', collapseHintOutside, true);
    };
  }, [hintExpanded]);

  return (
    <>
      <CanvasPanel className="canvas-float canvas-zoom canvas-hud-panel" data-testid="canvas-zoom-hud" data-canvas-surface="zoom-hud">
        <CanvasButton className="icon-button" title="缩小" onClick={onZoomOut}>
          <Minus size={16} />
        </CanvasButton>
        <span>{Math.round(zoom * 100)}%</span>
        <CanvasButton className="icon-button" title="放大" onClick={onZoomIn}>
          <Plus size={16} />
        </CanvasButton>
        <CanvasButton className="canvas-fit-button" title="适应视图" onClick={onResetViewport}>
          适应视图
        </CanvasButton>
        <CanvasPanSettingsControl canvasPanMode={canvasPanMode} onCanvasPanModeChange={onCanvasPanModeChange} />
      </CanvasPanel>

      <div className="canvas-bottom-right-hud" data-testid="canvas-bottom-right-hud" data-canvas-surface="bottom-hud">
        <CanvasPanel
          className={`canvas-hint canvas-hud-panel${hintExpanded ? ' is-expanded' : ''}`}
          data-testid="canvas-shortcut-hint"
          data-canvas-surface="shortcut-hint"
          role="button"
          tabIndex={0}
          aria-expanded={hintExpanded}
          aria-label="Canvas shortcut hints"
          title={hintExpanded ? 'Click to collapse hints' : 'Click to expand hints'}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            setHintExpanded((value) => !value);
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' && event.key !== ' ') {
              return;
            }
            event.preventDefault();
            event.stopPropagation();
            setHintExpanded((value) => !value);
          }}
        >
          {shortcutHint}
        </CanvasPanel>

        <CanvasPanel className="canvas-status-bar canvas-hud-panel" data-testid="canvas-status-bar" data-canvas-surface="status-bar">
          <span>{nodeCount} nodes</span>
          <span>{edgeCount} edges</span>
          <label>
            <input
              type="checkbox"
              checked={canvasPrefs.reduceTransparency}
              onChange={(event) => onUpdateCanvasPrefs({ reduceTransparency: event.target.checked })}
            />
            减少透明
          </label>
        </CanvasPanel>
      </div>

      <CanvasViewportUtilityBar
        canCopy={selectedNodes.length > 0}
        minimapVisible={canvasPrefs.showMinimap}
        onUndo={onUndoCanvas}
        onCopy={onCopySelection}
        onToggleMinimap={() => onUpdateCanvasPrefs({ showMinimap: !canvasPrefs.showMinimap })}
        onFit={onResetViewport}
      />

      {spacePanModeEnabled && spacePanActive ? (
        <CanvasPanel className="canvas-space-pan-cue canvas-float canvas-hud-panel" data-canvas-surface="space-pan-cue" aria-live="polite">
          <strong>Space 已按下</strong>
          <span>左键拖动将移动画布</span>
        </CanvasPanel>
      ) : null}

      {showSelectedNodeMini ? (
        <CanvasPanel
          className={[
            'canvas-float',
            'selected-node-mini',
            'canvas-hud-panel',
            selectedImageGeneratorCount ? 'has-selected-generators' : '',
            selectedImagePreviewCount ? 'has-image-preview-tools' : '',
          ].filter(Boolean).join(' ')}
          data-testid="selected-node-mini"
          data-canvas-surface="selected-node-mini"
        >
          <div className="selected-node-mini-main">
            <div>
              <strong>{selectedNodes.length === 1 ? selectedNodes[0].title : `${selectedNodes.length} 个节点`}</strong>
              <span>{selectedNodes.length === 1 ? getNodeTypeLabel(selectedNodes[0].type) : '多选'}</span>
            </div>
            {selectedImageGeneratorCount ? (
              <button
                className={`selected-node-run ${selectedImageGeneratorsRunning ? 'is-running' : ''}`}
                type="button"
                title={`批量生成 ${selectedImageGeneratorCount} 个图片节点`}
                onPointerDown={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                }}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onRunSelectedGenerators(selectedNodeIds);
                }}
              >
                {selectedImageGeneratorsRunning ? <Loader2 className="is-spinning" size={14} /> : <Play size={14} />}
                <span>生成 {selectedImageGeneratorCount}</span>
              </button>
            ) : null}
            {selectedImagePreviewCount ? (
              <div className="selected-node-image-tools" aria-label="图片预览显示方式">
                <button
                  className="icon-button"
                  data-testid="selected-image-preview-retouch"
                  type="button"
                  title="精修所选图片"
                  aria-label="精修所选图片"
                  disabled={!selectedImagePreviewCanRetouch}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    onOpenSelectedImagePreviewEdit();
                  }}
                >
                  <WandSparkles size={15} />
                </button>
                <button
                  className="icon-button"
                  data-testid="selected-image-preview-download"
                  type="button"
                  title="下载所选图片"
                  aria-label="下载所选图片"
                  disabled={!selectedImagePreviewCanDownload}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    onDownloadSelectedImagePreview();
                  }}
                >
                  <Download size={15} />
                </button>
                <button
                  className="icon-button"
                  data-testid="selected-image-preview-hide"
                  type="button"
                  title={`隐藏所选 ${selectedImagePreviewCount} 个图片缩略图`}
                  disabled={selectedHiddenImagePreviewCount === selectedImagePreviewCount}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    onHideSelectedImagePreviews();
                  }}
                >
                  <EyeOff size={15} />
                </button>
                <button
                  className="icon-button"
                  data-testid="selected-image-preview-collapse"
                  type="button"
                  title={`折叠所选 ${selectedImagePreviewCount} 个图片为卡片`}
                  disabled={selectedCollapsedImagePreviewCount === selectedImagePreviewCount}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    onCollapseSelectedImagePreviews();
                  }}
                >
                  <Layers3 size={15} />
                </button>
                <button
                  className="icon-button"
                  data-testid="selected-image-preview-restore"
                  type="button"
                  title="打开所选图片预览"
                  disabled={selectedImagePreviewsCompactCount === 0}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    onRestoreSelectedImagePreviews();
                  }}
                >
                  <Eye size={15} />
                </button>
              </div>
            ) : null}
            <button
              className="icon-button selected-node-delete"
              type="button"
              title="删除所选节点"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                onDeleteSelected();
              }}
            >
              <Trash2 size={15} />
            </button>
          </div>
          {selectedNodes.length > 1 ? (
            <div className="selected-node-align-tools" role="toolbar" aria-label="对齐与分布所选节点">
              <div className="selected-node-align-heading">
                <strong>对齐与分布</strong>
                <span>{selectedNodes.length >= 3 ? '可使用等距分布' : '选择 3 个节点可等距分布'}</span>
              </div>
              <div className="selected-node-align-actions">
                <AlignmentButton title="左对齐" disabled={false} onClick={() => onAlignSelectedNodes('left')}>
                  <AlignStartVertical size={15} />
                </AlignmentButton>
                <AlignmentButton title="水平居中对齐" disabled={false} onClick={() => onAlignSelectedNodes('centerX')}>
                  <AlignCenterVertical size={15} />
                </AlignmentButton>
                <AlignmentButton title="右对齐" disabled={false} onClick={() => onAlignSelectedNodes('right')}>
                  <AlignEndVertical size={15} />
                </AlignmentButton>
                <AlignmentButton title="顶部对齐" disabled={false} onClick={() => onAlignSelectedNodes('top')}>
                  <AlignStartHorizontal size={15} />
                </AlignmentButton>
                <AlignmentButton title="垂直居中对齐" disabled={false} onClick={() => onAlignSelectedNodes('centerY')}>
                  <AlignCenterHorizontal size={15} />
                </AlignmentButton>
                <AlignmentButton title="底部对齐" disabled={false} onClick={() => onAlignSelectedNodes('bottom')}>
                  <AlignEndHorizontal size={15} />
                </AlignmentButton>
                <span className="selected-node-align-divider" aria-hidden="true" />
                <AlignmentButton title="横向等距分布" disabled={selectedNodes.length < 3} onClick={() => onAlignSelectedNodes('distributeX')}>
                  <AlignHorizontalSpaceBetween size={15} />
                </AlignmentButton>
                <AlignmentButton title="纵向等距分布" disabled={selectedNodes.length < 3} onClick={() => onAlignSelectedNodes('distributeY')}>
                  <AlignVerticalSpaceBetween size={15} />
                </AlignmentButton>
                <AlignmentButton title="吸附到网格" disabled={false} onClick={() => onAlignSelectedNodes('grid')}>
                  <Layers3 size={15} />
                </AlignmentButton>
              </div>
            </div>
          ) : null}
        </CanvasPanel>
      ) : selectedEdgeId ? (
        <CanvasPanel className="canvas-float selected-node-mini canvas-hud-panel" data-canvas-surface="selected-edge-mini">
          <strong>已选择连线</strong>
          <span>按 Delete 删除</span>
        </CanvasPanel>
      ) : null}
    </>
  );
});

interface CanvasMinimapProps {
  minimapNodes: CanvasMinimapNodeItem[];
  minimapEdges: CanvasMinimapEdgeItem[];
  selectedNodeIdSet: ReadonlySet<string>;
  minimapViewportStyle: CSSProperties;
  onFocusMinimapPoint: (event: MouseEvent<HTMLDivElement>) => void;
  onFitCanvas: () => void;
}

export const CanvasMinimap = memo(function CanvasMinimap({
  minimapNodes,
  minimapEdges,
  selectedNodeIdSet,
  minimapViewportStyle,
  onFocusMinimapPoint,
  onFitCanvas,
}: CanvasMinimapProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useCanvasRenderDiagnostics('CanvasMinimap', {
    minimapNodes: minimapNodes.length,
    minimapEdges: minimapEdges.length,
    selectedNodes: selectedNodeIdSet.size,
  });

  const drawMinimap = useCallback(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!stage || !canvas || !context) {
      return;
    }
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(rect.width * pixelRatio));
    const height = Math.max(1, Math.round(rect.height * pixelRatio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    canvas.style.width = `${rect.width}px`;
    canvas.style.height = `${rect.height}px`;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, rect.width, rect.height);

    const styles = getComputedStyle(stage);
    const nodeSize = Number.parseFloat(styles.getPropertyValue('--canvas-minimap-node-size')) || 12;
    const nodeFill = styles.getPropertyValue('--canvas-minimap-node-fill').trim() || 'rgba(76, 161, 103, 0.44)';
    const nodeBorder = styles.getPropertyValue('--canvas-minimap-node-border').trim() || 'rgba(147, 245, 184, 0.5)';
    const selectedFill = styles.getPropertyValue('--canvas-minimap-selected-fill').trim() || 'rgba(111, 255, 160, 0.94)';
    const selectedBorder = styles.getPropertyValue('--canvas-minimap-selected-border').trim() || 'rgba(198, 255, 220, 0.9)';
    const edgeStroke = styles.getPropertyValue('--canvas-minimap-edge-stroke').trim() || 'rgba(190, 208, 198, 0.5)';

    context.strokeStyle = edgeStroke;
    context.lineWidth = 1;
    context.lineCap = 'round';
    minimapEdges.forEach((edge) => {
      const fromX = edge.fromX * rect.width;
      const fromY = edge.fromY * rect.height;
      const toX = edge.toX * rect.width;
      const toY = edge.toY * rect.height;
      const direction = toX >= fromX ? 1 : -1;
      const distance = Math.max(12, Math.abs(toX - fromX) * 0.46);
      context.beginPath();
      context.moveTo(fromX, fromY);
      context.bezierCurveTo(
        fromX + direction * distance,
        fromY,
        toX - direction * distance,
        toY,
        toX,
        toY,
      );
      context.stroke();
    });

    const drawNode = (node: CanvasMinimapNodeItem, selected: boolean) => {
      const nodeWidth = selected
        ? Math.max(30, node.width * rect.width * 0.65)
        : Math.max(nodeSize, Math.min(30, node.width * rect.width * 0.65));
      const nodeHeight = selected
        ? Math.max(28, node.height * rect.height * 0.72)
        : Math.max(12, Math.min(22, node.height * rect.height * 0.72));
      const left = Math.round(node.x * rect.width - nodeWidth / 2);
      const top = Math.round(node.y * rect.height - nodeHeight / 2);
      context.fillStyle = selected ? selectedFill : nodeFill;
      context.strokeStyle = selected ? selectedBorder : nodeBorder;
      context.lineWidth = selected ? 1.5 : 1;
      if (selected) {
        context.shadowColor = selectedBorder;
        context.shadowBlur = 2;
      }
      context.beginPath();
      context.roundRect(left, top, nodeWidth, nodeHeight, 2);
      context.fill();
      context.stroke();
      context.shadowBlur = 0;
    };

    minimapNodes.forEach((node) => {
      if (!selectedNodeIdSet.has(node.id)) {
        drawNode(node, false);
      }
    });
    minimapNodes.forEach((node) => {
      if (selectedNodeIdSet.has(node.id)) {
        drawNode(node, true);
      }
    });
  }, [minimapEdges, minimapNodes, selectedNodeIdSet]);

  useLayoutEffect(() => {
    drawMinimap();
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const observer = new ResizeObserver(drawMinimap);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [drawMinimap]);

  useLayoutEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(drawMinimap);
    observer.observe(root, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-canvas-theme'],
    });
    return () => observer.disconnect();
  }, [drawMinimap]);

  return (
    <CanvasPanel className="canvas-minimap canvas-float canvas-hud-panel" data-canvas-surface="minimap" onClick={onFocusMinimapPoint}>
      <div className="canvas-minimap-title">
        <MapIcon size={14} />
        <span>Minimap</span>
        <button
          type="button"
          title="适应画布内容"
          aria-label="适应画布内容"
          onClick={(event) => {
            event.stopPropagation();
            onFitCanvas();
          }}
        >
          <Maximize2 size={13} />
        </button>
      </div>
      <div ref={stageRef} className="canvas-minimap-stage">
        <canvas
          ref={canvasRef}
          className="canvas-minimap-node-layer"
          data-node-count={minimapNodes.length}
          data-edge-count={minimapEdges.length}
          aria-hidden="true"
        />
        <span className="canvas-minimap-viewport" style={minimapViewportStyle} />
      </div>
    </CanvasPanel>
  );
});
