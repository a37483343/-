import { AlertTriangle, CheckCircle2, Sparkles, Wand2, X } from 'lucide-react';
import { memo } from 'react';
import type { LayoutDiagnosticReport } from '../../canvas/layout/canvasAutoLayout';
import type { CanvasNodeData } from '../../types';

interface CanvasLayoutInspectorLayerProps {
  enabled: boolean;
  report: LayoutDiagnosticReport;
  nodes: CanvasNodeData[];
  onAutoLayout: () => void;
  onClose: () => void;
}

export const CanvasLayoutInspectorLayer = memo(function CanvasLayoutInspectorLayer({
  enabled,
  report,
  nodes,
  onAutoLayout,
  onClose,
}: CanvasLayoutInspectorLayerProps) {
  if (!enabled) return null;

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  return (
    <div className="canvas-layout-inspector-layer" data-testid="canvas-layout-inspector-layer">
      {/* 1. In-World Node Highlight Overlay */}
      {report.issues.map((issue) => {
        if (issue.type === 'overlap' && issue.rect) {
          return (
            <div
              key={issue.id}
              className="canvas-layout-inspector-box is-overlap"
              style={{
                left: issue.rect.x,
                top: issue.rect.y,
                width: issue.rect.width,
                height: issue.rect.height,
              }}
              title={issue.message}
            >
              <span className="canvas-layout-inspector-badge">
                <AlertTriangle size={11} /> 节点重叠
              </span>
            </div>
          );
        }

        if (issue.type === 'too-close' && issue.nodeIds.length >= 2) {
          const nodeA = nodeMap.get(issue.nodeIds[0]);
          const nodeB = nodeMap.get(issue.nodeIds[1]);
          if (!nodeA || !nodeB) return null;

          const minX = Math.min(nodeA.position.x, nodeB.position.x);
          const minY = Math.min(nodeA.position.y, nodeB.position.y);
          const maxX = Math.max(nodeA.position.x + (nodeA.size?.width ?? 320), nodeB.position.x + (nodeB.size?.width ?? 320));
          const maxY = Math.max(nodeA.position.y + (nodeA.size?.height ?? 200), nodeB.position.y + (nodeB.size?.height ?? 200));

          return (
            <div
              key={issue.id}
              className="canvas-layout-inspector-box is-too-close"
              style={{
                left: minX - 4,
                top: minY - 4,
                width: maxX - minX + 8,
                height: maxY - minY + 8,
              }}
              title={issue.message}
            >
              <span className="canvas-layout-inspector-badge is-warning">
                <AlertTriangle size={11} /> 间距拥挤
              </span>
            </div>
          );
        }

        return null;
      })}

      {/* 2. Floating Inspector Diagnostics HUD Card */}
      <aside className="canvas-layout-inspector-hud" role="dialog" aria-label="画布布局诊断面板">
        <div className="canvas-layout-inspector-hud-header">
          <div className="canvas-layout-inspector-hud-title">
            <span className={`canvas-layout-status-dot ${report.totalIssues > 0 ? 'is-alert' : 'is-ok'}`} />
            <strong>布局诊断 (Layout Inspector)</strong>
          </div>
          <button
            type="button"
            className="canvas-layout-inspector-close"
            title="关闭诊断模式"
            onClick={onClose}
          >
            <X size={14} />
          </button>
        </div>

        <div className="canvas-layout-inspector-hud-body">
          {report.totalIssues === 0 ? (
            <div className="canvas-layout-inspector-clean">
              <CheckCircle2 size={16} className="is-clean-icon" />
              <span>画布节点间距适中，流向清晰，未检测到重叠或拥挤。</span>
            </div>
          ) : (
            <ul className="canvas-layout-inspector-issue-list">
              {report.overlapCount > 0 && (
                <li className="is-danger">
                  <span className="layout-badge is-danger">严重问题</span>
                  <span><strong>{report.overlapCount} 处</strong> 节点直接重叠冲突</span>
                </li>
              )}
              {report.abnormalEdgeCount > 0 && (
                <li className="is-danger">
                  <span className="layout-badge is-danger">严重问题</span>
                  <span><strong>{report.abnormalEdgeCount} 处</strong> 异常连线或端点失效</span>
                </li>
              )}
              {report.tooCloseCount > 0 && (
                <li className="is-warning">
                  <span className="layout-badge is-warning">体验问题</span>
                  <span><strong>{report.tooCloseCount} 处</strong> 节点间距过窄 (小于60px)</span>
                </li>
              )}
              {report.crossingEdgesCount > 0 && (
                <li className="is-warning">
                  <span className="layout-badge is-warning">体验问题</span>
                  <span><strong>{report.crossingEdgesCount} 处</strong> 连线发生交叉</span>
                </li>
              )}
              {report.orphanedCount > 0 && (
                <li className="is-info">
                  <span className="layout-badge is-info">建议优化</span>
                  <span><strong>{report.orphanedCount} 处</strong> 孤立节点未接入流程</span>
                </li>
              )}
              {report.oversizedCount > 0 && (
                <li className="is-info">
                  <span className="layout-badge is-info">建议优化</span>
                  <span><strong>{report.oversizedCount} 处</strong> 节点尺寸偏大</span>
                </li>
              )}
            </ul>
          )}
        </div>

        <div className="canvas-layout-inspector-hud-footer">
          <button
            type="button"
            className="canvas-layout-inspector-tidy-btn"
            onClick={onAutoLayout}
          >
            <Wand2 size={14} />
            <span>一键自动整理画布</span>
          </button>
        </div>
      </aside>
    </div>
  );
});
