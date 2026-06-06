import { canvasClassNames } from '../../ui';

interface CanvasNodeStatusDotProps {
  statusClass: string;
  statusLabel?: string;
  className?: string;
}

export function CanvasNodeStatusDot({ statusClass, statusLabel, className }: CanvasNodeStatusDotProps) {
  return (
    <span
      className={canvasClassNames('canvas-node-status-dot', `canvas-node-status-dot--${statusClass}`, className)}
      title={statusLabel ? `Status: ${statusLabel}` : undefined}
    />
  );
}

