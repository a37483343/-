import type { CanvasEdgeData, CanvasEdgeHandle, CanvasNodeType, CanvasPoint } from '../types';

export interface ReferenceInputSlot {
  handle: CanvasEdgeHandle;
  label: string;
  edgeId?: string;
  assetIds: string[];
  sourceNodeId?: string;
  sourceNodeType?: CanvasNodeType;
  sourceTitle?: string;
}

export const REFERENCE_INPUT_HANDLE_PREFIX = 'reference-';
export const REFERENCE_INPUT_SLOT_SIZE = 40;
export const REFERENCE_INPUT_SLOT_GAP = 8;
export const REFERENCE_INPUT_SLOT_PITCH = REFERENCE_INPUT_SLOT_SIZE + REFERENCE_INPUT_SLOT_GAP;
export const REFERENCE_INPUT_SLOT_CENTER_X_OFFSET = 0;

export function referenceInputHandleForIndex(index: number): CanvasEdgeHandle {
  return `${REFERENCE_INPUT_HANDLE_PREFIX}${Math.max(1, Math.round(index))}` as CanvasEdgeHandle;
}

export function referenceInputIndexFromHandle(handle?: string) {
  const match = handle?.match(/^reference-(\d+)$/);
  if (!match) {
    return undefined;
  }
  const index = Number(match[1]);
  return Number.isFinite(index) && index > 0 ? index : undefined;
}

export function isReferenceInputHandle(handle?: string) {
  return Boolean(referenceInputIndexFromHandle(handle));
}

export function referenceInputSlotLabel(index: number) {
  return `图${index}`;
}

export function referenceInputSlotPoint(
  handle: CanvasEdgeHandle,
  frame: { x: number; y: number; width: number; height: number },
  slotCount = 1,
): CanvasPoint | undefined {
  const index = referenceInputIndexFromHandle(handle);
  if (!index) {
    return undefined;
  }

  const normalizedSlotCount = Math.max(1, Math.round(slotCount));
  const centeredOffset = (index - 1 - (normalizedSlotCount - 1) / 2) * REFERENCE_INPUT_SLOT_PITCH;
  return {
    x: frame.x - REFERENCE_INPUT_SLOT_CENTER_X_OFFSET,
    y: frame.y + frame.height / 2 + centeredOffset,
  };
}

export function compareReferenceInputEdges(left: CanvasEdgeData, right: CanvasEdgeData) {
  const leftIndex = referenceInputIndexFromHandle(left.toHandle) ?? Number.MAX_SAFE_INTEGER;
  const rightIndex = referenceInputIndexFromHandle(right.toHandle) ?? Number.MAX_SAFE_INTEGER;
  if (leftIndex !== rightIndex) {
    return leftIndex - rightIndex;
  }
  return left.id.localeCompare(right.id);
}

export function normalizeReferenceInputHandles<T extends Pick<CanvasEdgeData, 'toNodeId' | 'toPortId' | 'toHandle'>>(
  edges: T[],
  referencePortId: string,
) {
  const nextEdges = [...edges];
  let changed = false;
  const grouped = new Map<string, Array<{ edge: T; index: number }>>();

  edges.forEach((edge, index) => {
    if (edge.toPortId !== referencePortId) {
      return;
    }
    const group = grouped.get(edge.toNodeId) ?? [];
    group.push({ edge, index });
    grouped.set(edge.toNodeId, group);
  });

  grouped.forEach((group) => {
    group
      .sort((left, right) => {
        const leftIndex = referenceInputIndexFromHandle(left.edge.toHandle) ?? Number.MAX_SAFE_INTEGER;
        const rightIndex = referenceInputIndexFromHandle(right.edge.toHandle) ?? Number.MAX_SAFE_INTEGER;
        if (leftIndex !== rightIndex) {
          return leftIndex - rightIndex;
        }
        return left.index - right.index;
      })
      .forEach(({ edge, index }, slotIndex) => {
        const nextHandle = referenceInputHandleForIndex(slotIndex + 1);
        if (edge.toHandle !== nextHandle) {
          nextEdges[index] = { ...edge, toHandle: nextHandle };
          changed = true;
        }
      });
  });

  return changed ? nextEdges : edges;
}
