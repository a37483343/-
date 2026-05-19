import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import type { NodeRunStatus } from '../types';

interface WorkflowNodeProps {
  title: string;
  description: string;
  tag: string;
  status: NodeRunStatus;
  selected: boolean;
  metric?: string;
  children?: ReactNode;
}

const statusLabels: Record<NodeRunStatus, string> = {
  idle: '静 · 拖动',
  running: '运行中',
  success: '已完成',
  failed: '需处理',
};

function StatusIcon({ status }: { status: NodeRunStatus }) {
  if (status === 'running') {
    return <Loader2 className="node-status-icon is-spinning" size={16} />;
  }
  if (status === 'success') {
    return <CheckCircle2 className="node-status-icon" size={16} />;
  }
  if (status === 'failed') {
    return <XCircle className="node-status-icon" size={16} />;
  }
  return <span className="node-dot" />;
}

export function WorkflowNode({
  title,
  description,
  tag,
  status,
  selected,
  metric,
  children,
}: WorkflowNodeProps) {
  return (
    <article className={`workflow-node workflow-node--${status} ${selected ? 'is-selected' : ''}`}>
      <div className="workflow-node__topline">
        <StatusIcon status={status} />
        <span>{tag}</span>
        <span className="node-status">{statusLabels[status]}</span>
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
      {metric ? <div className="node-metric">{metric}</div> : null}
      {children ? <div className="workflow-node__icon">{children}</div> : null}
    </article>
  );
}
