import type { CanvasImageAnnotation, CanvasImageEditState, CanvasNodeData } from '../../types';

export function imageAnnotationsForNode(node?: Pick<CanvasNodeData, 'imageEditState'>) {
  return node?.imageEditState?.annotations ?? [];
}

export function withImageAnnotations(
  node: CanvasNodeData,
  updater: (annotations: CanvasImageAnnotation[]) => CanvasImageAnnotation[],
): Partial<CanvasNodeData> {
  const currentState = node.imageEditState;
  const annotations = updater(currentState?.annotations ?? []);
  const imageEditState: CanvasImageEditState = {
    layers: currentState?.layers ?? [],
    activeLayerId: currentState?.activeLayerId,
    resultAssetIds: currentState?.resultAssetIds,
    annotations,
    draftMask: currentState?.draftMask,
    maskSnapshots: currentState?.maskSnapshots,
    activeMaskSnapshotId: currentState?.activeMaskSnapshotId,
    revisions: currentState?.revisions,
    activeRevisionId: currentState?.activeRevisionId,
  };
  return { imageEditState };
}

export function addImageAnnotationPatch(
  node: CanvasNodeData,
  annotation: CanvasImageAnnotation,
): Partial<CanvasNodeData> {
  return withImageAnnotations(node, (annotations) => [...annotations, annotation]);
}

export function updateImageAnnotationPatch(
  node: CanvasNodeData,
  annotationId: string,
  patch: Partial<CanvasImageAnnotation>,
): Partial<CanvasNodeData> {
  return withImageAnnotations(node, (annotations) => annotations.map((annotation) => (
    annotation.id === annotationId
      ? { ...annotation, ...patch, updatedAt: new Date().toISOString() }
      : annotation
  )));
}

export function deleteImageAnnotationPatch(
  node: CanvasNodeData,
  annotationId: string,
): Partial<CanvasNodeData> {
  return withImageAnnotations(node, (annotations) => annotations.filter((annotation) => annotation.id !== annotationId));
}

export function clearImageAnnotationsPatch(node: CanvasNodeData): Partial<CanvasNodeData> {
  return withImageAnnotations(node, () => []);
}
