import { memo } from 'react';
import type { CanvasNodeType } from '../../types';

export interface DragProxyItem {
  id: string;
  type: CanvasNodeType;
  title: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  selected: boolean;
}

interface DragProxyLayerProps {
  items: DragProxyItem[];
  registerProxyElement: (nodeId: string, element: HTMLDivElement | null) => void;
}

export const DragProxyLayer = memo(function DragProxyLayer({
  items,
  registerProxyElement,
}: DragProxyLayerProps) {
  if (!items.length) {
    return null;
  }

  return (
    <div className="drag-proxy-layer" aria-hidden="true">
      {items.map((item) => {
        const compact = item.width < 220 || item.height < 112;
        const title = item.title.trim() || item.label;

        return (
          <div
            key={item.id}
            ref={(element) => registerProxyElement(item.id, element)}
            className={[
              'drag-proxy-item',
              `drag-proxy-item--${item.type}`,
              item.selected ? 'is-selected' : '',
              compact ? 'is-compact' : '',
            ].filter(Boolean).join(' ')}
            data-node-id={item.id}
            style={{
              width: item.width,
              height: item.height,
              transform: `translate3d(${item.x}px, ${item.y}px, 0)`,
            }}
          >
            <div className="drag-proxy-item__header">
              <span className="drag-proxy-item__type">{item.label}</span>
            </div>
            {!compact ? (
              <div className="drag-proxy-item__title">{title}</div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
});
