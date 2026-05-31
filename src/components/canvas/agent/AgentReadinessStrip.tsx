import { CheckCircle2, CircleAlert, CircleDashed } from 'lucide-react';
import { memo } from 'react';

export interface AgentReadinessItem {
  label: string;
  detail: string;
  status: 'ready' | 'warning' | 'blocked';
}

function readinessIcon(status: AgentReadinessItem['status']) {
  if (status === 'ready') return <CheckCircle2 size={12} />;
  if (status === 'warning') return <CircleDashed size={12} />;
  return <CircleAlert size={12} />;
}

export const AgentReadinessStrip = memo(function AgentReadinessStrip({
  items,
}: {
  items: AgentReadinessItem[];
}) {
  return (
    <div className="agent-node-readiness-strip">
      {items.map((item) => (
        <span className={`is-${item.status}`} key={item.label} title={item.detail}>
          {readinessIcon(item.status)}
          {item.label}
        </span>
      ))}
    </div>
  );
});
