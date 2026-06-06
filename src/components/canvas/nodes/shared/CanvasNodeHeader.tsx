import type { PointerEventHandler, ReactNode } from 'react';
import { canvasClassNames } from '../../ui';
import { CanvasNodeStatusDot } from './CanvasNodeStatusDot';

interface CanvasNodeHeaderProps {
  actions?: ReactNode;
  className?: string;
  icon: ReactNode;
  onTitleChange: (title: string) => void;
  onTitlePointerDown: PointerEventHandler<HTMLInputElement>;
  stageTag?: ReactNode;
  statusClass: string;
  statusLabel: string;
  title: string;
  titleAriaLabel?: string;
  typeLabel: string;
}

export function CanvasNodeHeader({
  actions,
  className,
  icon,
  onTitleChange,
  onTitlePointerDown,
  stageTag,
  statusClass,
  statusLabel,
  title,
  titleAriaLabel = 'Node title',
  typeLabel,
}: CanvasNodeHeaderProps) {
  return (
    <div className={canvasClassNames('free-node-title', className)}>
      <label className="node-title-badge" title={`${typeLabel}: ${title}`}>
        {icon}
        <input
          className="node-title-input"
          value={title}
          aria-label={titleAriaLabel}
          onPointerDown={onTitlePointerDown}
          onChange={(event) => onTitleChange(event.target.value)}
        />
        <span className="node-title-text" aria-hidden="true">
          {title}
        </span>
        <CanvasNodeStatusDot statusClass={statusClass} statusLabel={statusLabel} />
      </label>
      {stageTag ? <span className="node-stage-tag">{stageTag}</span> : null}
      {actions}
    </div>
  );
}

