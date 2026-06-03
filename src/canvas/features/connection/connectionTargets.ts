import { PORTS } from '../../nodeRegistry';
import { isReferenceInputHandle, referenceInputHandleForIndex } from '../../referenceInputSlots';
import type { CanvasEdgeData, CanvasEdgeHandle } from '../../../types';

export function referenceSlotTargetFromElement(element: Element | null) {
  const slot = element?.closest<HTMLElement>('[data-reference-slot]');
  const nodeId = slot?.dataset.referenceSlotNodeId;
  const handle = slot?.dataset.referenceSlotHandle;
  if (!slot || !nodeId || !isReferenceInputHandle(handle)) {
    return undefined;
  }
  return { element: slot, nodeId, handle: handle as CanvasEdgeHandle };
}

export function edgeTypeForInputPort(toPortId: string): CanvasEdgeData['type'] {
  if (toPortId === PORTS.generatorReferencesIn) {
    return 'reference';
  }
  if (toPortId === PORTS.imageIn) {
    return 'result';
  }
  if (toPortId === PORTS.textIn) {
    return 'text-result';
  }
  return 'prompt';
}

export function nextReferenceInputHandleForNode(edges: CanvasEdgeData[], nodeId: string) {
  const count = edges.filter((edge) => (
    edge.toNodeId === nodeId && edge.toPortId === PORTS.generatorReferencesIn
  )).length;
  return referenceInputHandleForIndex(count + 1);
}
