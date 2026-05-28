import type { CSSProperties, PointerEvent } from 'react';
import { useEffect, useRef, useState } from 'react';

type AssetReorderDrag = {
  assetId: string;
  overAssetId: string;
  pointerId: number;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  itemCenters: Array<{ assetId: string; x: number; y: number }>;
  moved: boolean;
};

function sameStringList(left: string[], right: string[]) {
  return left.length === right.length && left.every((item, index) => item === right[index]);
}

function moveStringItem(values: string[], activeId: string, overId: string) {
  const fromIndex = values.indexOf(activeId);
  const toIndex = values.indexOf(overId);
  if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) {
    return values;
  }

  const next = [...values];
  const [item] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, item);
  return next;
}

export function useAssetReorder(
  assetIds: string[],
  onReorder?: (assetIds: string[]) => void,
) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<AssetReorderDrag | null>(null);
  const [dragState, setDragState] = useState<AssetReorderDrag | null>(null);
  const canReorder = Boolean(onReorder && assetIds.length > 1);
  const displayAssetIds = assetIds;

  function updateDragState(next: AssetReorderDrag | null) {
    dragStateRef.current = next;
    setDragState(next);
  }

  useEffect(() => {
    const current = dragStateRef.current;
    if (!current) {
      return;
    }
    if (!assetIds.includes(current.assetId) || !assetIds.includes(current.overAssetId)) {
      updateDragState(null);
    }
  }, [assetIds]);

  function startDrag(event: PointerEvent<HTMLElement>, assetId: string) {
    if (!canReorder || event.button !== 0) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    const itemCenters = Array.from(rootRef.current?.querySelectorAll<HTMLElement>('[data-sortable-asset-id]') ?? [])
      .map((item) => {
        const itemAssetId = item.dataset.sortableAssetId;
        const rect = item.getBoundingClientRect();
        return itemAssetId && assetIds.includes(itemAssetId)
          ? { assetId: itemAssetId, x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
          : undefined;
      })
      .filter((item): item is { assetId: string; x: number; y: number } => Boolean(item));
    event.currentTarget.setPointerCapture(event.pointerId);
    updateDragState({
      assetId,
      overAssetId: assetId,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      currentX: event.clientX,
      currentY: event.clientY,
      itemCenters: itemCenters.length ? itemCenters : [{ assetId, x: event.clientX, y: event.clientY }],
      moved: false,
    });
  }

  function closestAssetId(clientX: number, clientY: number, current: AssetReorderDrag) {
    let closest = current.overAssetId;
    let closestDistance = Number.POSITIVE_INFINITY;
    current.itemCenters.forEach((item) => {
      if (!assetIds.includes(item.assetId)) {
        return;
      }
      const distance = Math.hypot(
        clientX - item.x,
        clientY - item.y,
      );
      if (distance < closestDistance) {
        closest = item.assetId;
        closestDistance = distance;
      }
    });

    return closest;
  }

  function moveDrag(event: PointerEvent<HTMLElement>) {
    const current = dragStateRef.current;
    if (!current || current.pointerId !== event.pointerId) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    const distance = Math.hypot(event.clientX - current.startX, event.clientY - current.startY);
    const moved = current.moved || distance > 4;
    const overAssetId = moved ? closestAssetId(event.clientX, event.clientY, current) : current.overAssetId;

    if (
      moved !== current.moved ||
      overAssetId !== current.overAssetId ||
      event.clientX !== current.currentX ||
      event.clientY !== current.currentY
    ) {
      updateDragState({
        ...current,
        currentX: event.clientX,
        currentY: event.clientY,
        moved,
        overAssetId,
      });
    }
  }

  function endDrag(event: PointerEvent<HTMLElement>) {
    const current = dragStateRef.current;
    if (!current || current.pointerId !== event.pointerId) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    updateDragState(null);

    if (current.moved && current.assetId !== current.overAssetId) {
      const nextAssetIds = moveStringItem(assetIds, current.assetId, current.overAssetId);
      if (!sameStringList(nextAssetIds, assetIds)) {
        onReorder?.(nextAssetIds);
      }
    }
  }

  function cancelDrag(event: PointerEvent<HTMLElement>) {
    const current = dragStateRef.current;
    if (!current || current.pointerId !== event.pointerId) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    updateDragState(null);
  }

  function itemStyle(assetId: string): CSSProperties | undefined {
    if (dragState?.assetId !== assetId) {
      return undefined;
    }

    return {
      '--asset-drag-x': `${dragState.currentX - dragState.startX}px`,
      '--asset-drag-y': `${dragState.currentY - dragState.startY}px`,
    } as CSSProperties;
  }

  function itemProps(assetId: string) {
    return {
      'data-sortable-asset-id': assetId,
      'data-dragging': dragState?.assetId === assetId ? 'true' : undefined,
      'data-drop-target': dragState?.moved && dragState.assetId !== assetId && dragState.overAssetId === assetId ? 'true' : undefined,
      'aria-grabbed': dragState?.assetId === assetId ? true : undefined,
      style: itemStyle(assetId),
      onPointerDown: (event: PointerEvent<HTMLElement>) => startDrag(event, assetId),
      onPointerMove: moveDrag,
      onPointerUp: endDrag,
      onPointerCancel: cancelDrag,
    };
  }

  return {
    canReorder,
    displayAssetIds,
    dragState,
    itemProps,
    rootRef,
  };
}
