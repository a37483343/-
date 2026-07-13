import { Image as ImageIcon, ImageOff, Plus } from 'lucide-react';
import type { PointerEvent } from 'react';
import { useAssetReorder } from '../../../../hooks/useAssetReorder';
import { selectCanvasIsPanning, useCanvasInteractionModeStore } from '../../../../stores/canvasInteractionModeStore';
import type { CanvasEdgeHandle, CanvasNodeData } from '../../../../types';
import type { ReferenceInputSlot } from '../../../../canvas/referenceInputSlots';
import { CanvasAssetPreview } from '../image-preview/CanvasAssetPreview';

function stopNodeInput(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

export function DraggableReferenceInputRail({
  node,
  slots,
  onConnectStart,
  onReorderSlots,
}: {
  node: CanvasNodeData;
  slots?: ReferenceInputSlot[];
  onConnectStart: (event: PointerEvent<HTMLButtonElement>, node: CanvasNodeData, handle: CanvasEdgeHandle) => void;
  onReorderSlots?: (nodeId: string, edgeIds: string[]) => void;
}) {
  const lightweight = useCanvasInteractionModeStore(selectCanvasIsPanning);
  if (!slots?.length) {
    return null;
  }

  const occupiedEdgeIds = slots.map((slot) => slot.edgeId).filter(Boolean) as string[];
  const { canReorder, dragState, itemProps, rootRef } = useAssetReorder(
    occupiedEdgeIds,
    occupiedEdgeIds.length > 1 && onReorderSlots ? (nextEdgeIds) => onReorderSlots(node.id, nextEdgeIds) : undefined,
  );

  return (
    <div
      ref={rootRef}
      className={`reference-input-rail ${canReorder ? 'is-reorderable' : ''} ${dragState ? 'is-reordering' : ''}`.trim()}
      aria-label="Reference image inputs"
    >
      {slots.map((slot) => {
        const occupied = Boolean(slot.edgeId);
        const hasAssets = slot.assetIds.length > 0;
        const pending = occupied && !hasAssets;
        const reorderProps = occupied && slot.edgeId && canReorder ? itemProps(slot.edgeId) : {};
        const title = pending
          ? `${slot.label}: 已连接${slot.sourceTitle ? `「${slot.sourceTitle}」` : '来源节点'}，但还没有可用参考图。请先在来源节点保存图片输出。`
          : occupied
            ? `${slot.label}: 已连接 ${slot.assetIds.length} 张参考图${canReorder ? '，可拖动排序' : ''}`
            : `${slot.label}: 连接或从这个参考图槽开始连线`;
        return (
          <div
            className={`reference-input-slot-wrap ${lightweight ? 'is-lightweight' : ''}`}
            key={slot.edgeId ?? slot.handle}
            data-reference-slot="true"
            data-reference-slot-node-id={node.id}
            data-reference-slot-handle={slot.handle}
            {...reorderProps}
          >
            <button
              className={[
                'reference-input-slot',
                occupied ? 'is-occupied' : 'is-empty',
                pending ? 'is-pending' : '',
                lightweight ? 'is-lightweight' : '',
              ].filter(Boolean).join(' ')}
              type="button"
              title={title}
              aria-label={title}
              data-reference-slot="true"
              data-reference-slot-node-id={node.id}
              data-reference-slot-handle={slot.handle}
              onPointerDown={(event) => {
                if (occupied) {
                  if (!canReorder) {
                    stopNodeInput(event);
                  }
                  return;
                }
                onConnectStart(event, node, slot.handle);
              }}
            >
              <span className="reference-input-slot__dot" aria-hidden="true">
                {slot.assetIds[0] ? (
                  lightweight ? <ImageIcon size={14} /> : <CanvasAssetPreview assetId={slot.assetIds[0]} alt={slot.label} />
                ) : pending ? (
                  <ImageOff size={18} />
                ) : (
                  <Plus size={18} />
                )}
              </span>
              <span className="reference-input-slot__label">{slot.label}</span>
            </button>
          </div>
        );
      })}
    </div>
  );
}
