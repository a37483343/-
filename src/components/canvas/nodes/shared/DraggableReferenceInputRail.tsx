import { Image as ImageIcon, Plus } from 'lucide-react';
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
        const reorderProps = occupied && slot.edgeId && canReorder ? itemProps(slot.edgeId) : {};
        const title = occupied
          ? `${slot.label}: connected ${Math.max(1, slot.assetIds.length)} reference image${canReorder ? ', drag to reorder' : ''}`
          : `${slot.label}: connect or start from this reference slot`;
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
              className={`reference-input-slot ${occupied ? 'is-occupied' : 'is-empty'} ${lightweight ? 'is-lightweight' : ''}`}
              type="button"
              title={title}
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
