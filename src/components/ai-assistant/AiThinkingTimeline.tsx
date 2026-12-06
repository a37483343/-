import { useState, memo } from 'react';
import { Check, ChevronDown, ChevronRight, Loader2, Circle } from 'lucide-react';

export interface TimelineStep {
  id: string;
  label: string;
  status: 'done' | 'active' | 'pending';
  detail?: string;
}

interface AiThinkingTimelineProps {
  steps?: TimelineStep[];
  activeTask?: string;
  defaultExpanded?: boolean;
}

export const AiThinkingTimeline = memo(function AiThinkingTimeline({
  steps,
  activeTask = 'AI 思考与编排中...',
  defaultExpanded = true,
}: AiThinkingTimelineProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  // Default demonstration steps if none passed
  const activeSteps: TimelineStep[] = steps && steps.length > 0 ? steps : [
    { id: '1', label: '分析画布上下文与节点关系', status: 'done', detail: '已读取当前关联节点的数据槽位与分辨率配置' },
    { id: '2', label: '检查多模态参考图输入', status: 'done', detail: '已提取 2 张高保真风格参考图' },
    { id: '3', label: '优化提示词与生成控制流', status: 'active', detail: '正在增强光影、构图细节与负向提示词' },
    { id: '4', label: '调度下游生成任务', status: 'pending', detail: '准备调用高规格生图通道并发渲染' },
  ];

  const doneCount = activeSteps.filter((s) => s.status === 'done').length;
  const isAllDone = doneCount === activeSteps.length;

  return (
    <div className="ai-thinking-timeline" role="region" aria-label="AI 思考进度流">
      <div
        className="ai-thinking-timeline__header"
        onClick={() => setExpanded((prev) => !prev)}
        title="点击展开或折叠思考步骤"
      >
        <div className="ai-thinking-timeline__status-badge">
          {isAllDone ? (
            <span className="ai-thinking-timeline__indicator is-done">
              <Check size={12} />
            </span>
          ) : (
            <span className="ai-thinking-timeline__indicator is-active">
              <Loader2 size={12} className="is-spinning" />
            </span>
          )}
          <strong className="ai-thinking-timeline__title">
            {isAllDone ? '思考与编排完成' : activeTask}
          </strong>
        </div>

        <div className="ai-thinking-timeline__controls">
          <span className="ai-thinking-timeline__step-counter">
            {doneCount} / {activeSteps.length}
          </span>
          <button type="button" className="ai-thinking-timeline__toggle-btn" aria-expanded={expanded}>
            {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
        </div>
      </div>

      {expanded ? (
        <div className="ai-thinking-timeline__body">
          <ul className="ai-thinking-timeline__steps">
            {activeSteps.map((step) => {
              const isDone = step.status === 'done';
              const isActive = step.status === 'active';

              return (
                <li
                  key={step.id}
                  className={`ai-thinking-timeline__step is-${step.status}`}
                >
                  <div className="ai-thinking-timeline__icon-column">
                    {isDone ? (
                      <span className="ai-step-icon is-done">
                        <Check size={11} />
                      </span>
                    ) : isActive ? (
                      <span className="ai-step-icon is-active">
                        <span className="ai-step-pulse-ring" />
                        <span className="ai-step-dot" />
                      </span>
                    ) : (
                      <span className="ai-step-icon is-pending">
                        <Circle size={8} />
                      </span>
                    )}
                    <span className="ai-step-line" />
                  </div>

                  <div className="ai-thinking-timeline__content">
                    <span className="ai-thinking-timeline__step-label">{step.label}</span>
                    {step.detail ? (
                      <span className="ai-thinking-timeline__step-detail">{step.detail}</span>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
});
