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

export function connectionPreviewTargetFromClientPoint(clientX: number, clientY: number) {
  const element = document.elementFromPoint(clientX, clientY);
  const slotTarget = referenceSlotTargetFromElement(element);
  const nodeElement = slotTarget?.element.closest<HTMLElement>('.node-position') ??
    element?.closest<HTMLElement>('.node-position');
  const nodeId = slotTarget?.nodeId ?? nodeElement?.dataset.nodeId;
  const card = nodeElement?.querySelector<HTMLElement>('.canvas-node');
  return { element, slotTarget, nodeElement, nodeId, card };
}

export function connectionCompletionTargetFromClientPoint(
  clientX: number,
  clientY: number,
  fromNodeId: string,
) {
  const element = document.elementFromPoint(clientX, clientY);
  const slotTarget = referenceSlotTargetFromElement(element);
  const target = element?.closest<HTMLElement>('[data-connect-target]');
  const hoveredNode = slotTarget?.element.closest<HTMLElement>('.node-position') ??
    element?.closest<HTMLElement>('.node-position');
  const hoveredNodeId = hoveredNode?.dataset.nodeId;
  const fallbackTargetNodeId = hoveredNodeId && hoveredNodeId !== fromNodeId ? hoveredNodeId : undefined;
  const targetNodeId = slotTarget?.nodeId ?? target?.dataset.connectTarget ?? fallbackTargetNodeId;
  return { element, slotTarget, target, hoveredNode, hoveredNodeId, targetNodeId };
}

export function edgeTypeForInputPort(toPortId: string): CanvasEdgeData['type'] {
  if (toPortId === PORTS.generatorReferencesIn) {
    return 'reference';
  }
  if (toPortId === PORTS.imageIn) {
    return 'result';
  }
  if (toPortId === PORTS.videoIn) {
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
