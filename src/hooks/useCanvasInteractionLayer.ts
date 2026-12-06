import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { useEdgeDomUpdater } from '../canvas/hooks/useEdgeDomUpdater';
import { useCanvasViewport } from '../canvas/hooks/useCanvasViewport';
import { requestCanvasRasterImageLayerDraw } from '../canvas/image-layer/rasterImageEvents';
import type { CanvasEdgeData, CanvasNodeData, CanvasPoint, CanvasSize } from '../types';

export type CanvasSnapKind = 'node' | 'grid';
export type CanvasSnapAlignment = 'start' | 'center' | 'end';

export interface CanvasSnapFeedback {
  x: number;
  y: number;
  scale: number;
  kind: CanvasSnapKind | 'mixed';
  label: string;
}

export type CanvasSnapGuide =
  | { axis: 'vertical'; x: number; from: number; to: number; kind: CanvasSnapKind; alignment: CanvasSnapAlignment }
  | { axis: 'horizontal'; y: number; from: number; to: number; kind: CanvasSnapKind; alignment: CanvasSnapAlignment };

interface CanvasInteractionLayerOptions {
  worldRef: RefObject<HTMLDivElement | null>;
  gridRef: RefObject<HTMLDivElement | null>;
  nodes: CanvasNodeData[];
  edges: CanvasEdgeData[];
  nodeHandlePoint: (node: CanvasNodeData, handle: CanvasEdgeData['fromHandle']) => CanvasPoint;
  edgePath: (from: CanvasPoint, to: CanvasPoint) => string;
}

export function useCanvasInteractionLayer({
  worldRef,
  gridRef,
  nodes,
  edges,
  nodeHandlePoint,
  edgePath,
}: CanvasInteractionLayerOptions) {
  const nodeElementByIdRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const annotationFrameElementsByNodeIdRef = useRef<Map<string, Set<SVGSVGElement>>>(new Map());
  const selectionBoxElementRef = useRef<HTMLDivElement | null>(null);
  const connectionDraftElementRef = useRef<SVGPathElement | null>(null);
  const snapGuideElementByAxisRef = useRef<{ vertical?: HTMLDivElement | null; horizontal?: HTMLDivElement | null }>({});
  const snapFeedbackElementRef = useRef<HTMLDivElement | null>(null);
  const snapFeedbackPartsRef = useRef<{
    nodeChip?: HTMLSpanElement;
    gridChip?: HTMLSpanElement;
    detail?: HTMLSpanElement;
  }>({});
  const previewPositionsRef = useRef<Map<string, CanvasPoint> | null>(null);
  const previewSizesRef = useRef<Map<string, CanvasSize> | null>(null);
  const dragGhostLayerRef = useRef<HTMLDivElement | null>(null);
  const dragGhostNodeIdsRef = useRef<Set<string>>(new Set());
  const nodeByIdRef = useRef(new Map(nodes.map((node) => [node.id, node])));
  const edgesRef = useRef(edges);
  const {
    registerEdgeElement,
    syncConnectedEdgeDomPositions: syncConnectedEdgeDomPositionsBase,
    syncEdgeDomPositions,
  } = useEdgeDomUpdater({
    nodes,
    edges,
    nodeHandlePoint,
    edgePath,
  });
  const { applyViewportDom } = useCanvasViewport({ worldRef, gridRef });

  function applySelectionBoxChrome(element: HTMLDivElement) {
    element.style.setProperty('border-radius', '0', 'important');
    element.style.setProperty('border-color', 'rgba(98, 201, 160, 0.78)', 'important');
    element.style.setProperty('background', 'rgba(98, 201, 160, 0.09)', 'important');
    element.style.setProperty(
      'box-shadow',
      'inset 0 0 0 1px rgba(199, 255, 221, 0.1), 0 0 0 1px rgba(0, 0, 0, 0.12)',
      'important',
    );
    element.style.setProperty('filter', 'none', 'important');
    element.style.setProperty('backdrop-filter', 'none', 'important');
    element.style.setProperty('-webkit-backdrop-filter', 'none', 'important');
  }

  useEffect(() => {
    nodeByIdRef.current = new Map(nodes.map((node) => [node.id, node]));
  }, [nodes]);

  useEffect(() => {
    edgesRef.current = edges;
  }, [edges]);

  useEffect(() => () => {
    dragGhostLayerRef.current?.remove();
    dragGhostLayerRef.current = null;
    dragGhostNodeIdsRef.current.clear();
  }, []);

  useLayoutEffect(() => {
    const world = worldRef.current;
    if (!world) {
      return undefined;
    }
    const element = document.createElement('div');
    element.className = 'canvas-snap-feedback';
    element.dataset.snapKind = 'node';
    element.setAttribute('role', 'status');
    element.setAttribute('aria-live', 'polite');
    element.setAttribute('aria-hidden', 'true');
    const nodeChip = document.createElement('span');
    nodeChip.className = 'canvas-snap-feedback__chip is-node';
    nodeChip.textContent = '节点';
    const gridChip = document.createElement('span');
    gridChip.className = 'canvas-snap-feedback__chip is-grid';
    gridChip.textContent = '网格';
    const detail = document.createElement('span');
    detail.className = 'canvas-snap-feedback__detail';
    element.append(nodeChip, gridChip, detail);
    world.appendChild(element);
    snapFeedbackElementRef.current = element;
    snapFeedbackPartsRef.current = { nodeChip, gridChip, detail };
    return () => {
      if (snapFeedbackElementRef.current === element) {
        snapFeedbackElementRef.current = null;
      }
      snapFeedbackPartsRef.current = {};
      element.remove();
    };
  }, [worldRef]);

  const syncConnectedEdgeDomPositions = useCallback((
    changedIds: Set<string>,
    previewPositions?: Map<string, CanvasPoint> | null,
    previewSizes?: Map<string, CanvasSize> | null,
    options?: { syncHitPath?: boolean },
  ) => {
    const updated = syncConnectedEdgeDomPositionsBase(changedIds, previewPositions, previewSizes, options);
    if (updated > 0 || !changedIds.size) {
      return updated;
    }

    const connectedEdgeIds = edgesRef.current
      .filter((edge) => changedIds.has(edge.fromNodeId) || changedIds.has(edge.toNodeId))
      .map((edge) => edge.id);
    return connectedEdgeIds.length
      ? syncEdgeDomPositions(connectedEdgeIds, previewPositions, previewSizes, options)
      : 0;
  }, [syncConnectedEdgeDomPositionsBase, syncEdgeDomPositions]);

  const registerNodeElement = useCallback((nodeId: string, element: HTMLDivElement | null) => {
    if (element) {
      nodeElementByIdRef.current.set(nodeId, element);
      return;
    }
    nodeElementByIdRef.current.delete(nodeId);
  }, []);

  const registerAnnotationFrameElement = useCallback((
    nodeId: string,
    element: SVGSVGElement | null,
    previousElement?: SVGSVGElement | null,
  ) => {
    const elementsByNodeId = annotationFrameElementsByNodeIdRef.current;
    if (previousElement && previousElement !== element) {
      const currentElements = elementsByNodeId.get(nodeId);
      currentElements?.delete(previousElement);
      if (currentElements && currentElements.size === 0) {
        elementsByNodeId.delete(nodeId);
      }
    }
    if (!element) {
      return;
    }
    const currentElements = elementsByNodeId.get(nodeId) ?? new Set<SVGSVGElement>();
    currentElements.add(element);
    elementsByNodeId.set(nodeId, currentElements);
  }, []);

  function nodeCardElement(nodeElement: HTMLDivElement) {
    return nodeElement.querySelector<HTMLElement>('.canvas-node');
  }

  function annotationFrameElementsForNode(nodeId: string) {
    return Array.from(annotationFrameElementsByNodeIdRef.current.get(nodeId) ?? []);
  }

  function applyAnnotationPreviewPositions(previewPositions: Map<string, CanvasPoint>) {
    previewPositions.forEach((position, id) => {
      const node = nodeByIdRef.current.get(id);
      if (!node) {
        return;
      }
      const dx = position.x - node.position.x;
      const dy = position.y - node.position.y;
      annotationFrameElementsForNode(id).forEach((element) => {
        element.style.transform = dx || dy
          ? `translate3d(${dx}px, ${dy}px, 0)`
          : '';
      });
    });
  }

  function clearAnnotationPreviewPositions(nodeIds?: Set<string>) {
    annotationFrameElementsByNodeIdRef.current.forEach((elements, nodeId) => {
      if (nodeIds && !nodeIds.has(nodeId)) {
        return;
      }
      elements.forEach((element) => {
        element.style.transform = '';
      });
    });
  }

  const registerSelectionBoxElement = useCallback((element: HTMLDivElement | null) => {
    if (element) {
      applySelectionBoxChrome(element);
    }
    selectionBoxElementRef.current = element;
  }, []);

  const registerConnectionDraftElement = useCallback((element: SVGPathElement | null) => {
    connectionDraftElementRef.current = element;
  }, []);

  const registerSnapGuideElement = useCallback((axis: CanvasSnapGuide['axis'], element: HTMLDivElement | null) => {
    snapGuideElementByAxisRef.current[axis === 'vertical' ? 'vertical' : 'horizontal'] = element;
  }, []);

  const applySelectionPreview = useCallback((start: CanvasPoint, current: CanvasPoint) => {
    const element = selectionBoxElementRef.current;
    if (!element) {
      return;
    }
    element.style.display = 'block';
    element.style.left = `${Math.min(start.x, current.x)}px`;
    element.style.top = `${Math.min(start.y, current.y)}px`;
    element.style.width = `${Math.abs(current.x - start.x)}px`;
    element.style.height = `${Math.abs(current.y - start.y)}px`;
  }, []);

  const clearSelectionPreview = useCallback(() => {
    const element = selectionBoxElementRef.current;
    if (element) {
      element.style.display = 'none';
    }
  }, []);

  const applyConnectionDraftPreview = useCallback((startWorld: CanvasPoint, currentWorld: CanvasPoint) => {
    const element = connectionDraftElementRef.current;
    if (!element) {
      return;
    }
    element.setAttribute('d', edgePath(startWorld, currentWorld));
    element.style.display = 'block';
  }, [edgePath]);

  const clearConnectionDraftPreview = useCallback(() => {
    const element = connectionDraftElementRef.current;
    if (element) {
      element.style.display = 'none';
      element.removeAttribute('d');
    }
  }, []);

  const applySnapGuidePreview = useCallback((guides: CanvasSnapGuide[], feedback?: CanvasSnapFeedback) => {
    const vertical = guides.find((guide) => guide.axis === 'vertical');
    const horizontal = guides.find((guide) => guide.axis === 'horizontal');
    const verticalElement = snapGuideElementByAxisRef.current.vertical;
    const horizontalElement = snapGuideElementByAxisRef.current.horizontal;

    if (verticalElement) {
      if (vertical) {
        verticalElement.dataset.snapKind = vertical.kind;
        verticalElement.dataset.snapLabel = vertical.kind === 'node' ? '节点' : '网格';
        verticalElement.style.display = 'block';
        verticalElement.style.left = `${vertical.x}px`;
        verticalElement.style.top = `${vertical.from}px`;
        verticalElement.style.height = `${Math.max(1, vertical.to - vertical.from)}px`;
      } else {
        verticalElement.style.display = 'none';
      }
    }

    if (horizontalElement) {
      if (horizontal) {
        horizontalElement.dataset.snapKind = horizontal.kind;
        horizontalElement.dataset.snapLabel = horizontal.kind === 'node' ? '节点' : '网格';
        horizontalElement.style.display = 'block';
        horizontalElement.style.left = `${horizontal.from}px`;
        horizontalElement.style.top = `${horizontal.y}px`;
        horizontalElement.style.width = `${Math.max(1, horizontal.to - horizontal.from)}px`;
      } else {
        horizontalElement.style.display = 'none';
      }
    }
    const feedbackElement = snapFeedbackElementRef.current;
    if (feedbackElement) {
      if (feedback) {
        const parts = snapFeedbackPartsRef.current;
        const detailLabel = feedback.label.split(' · ').slice(1).join(' · ');
        if (parts.nodeChip) {
          parts.nodeChip.hidden = feedback.kind === 'grid';
        }
        if (parts.gridChip) {
          parts.gridChip.hidden = feedback.kind === 'node';
        }
        if (parts.detail && parts.detail.textContent !== detailLabel) {
          parts.detail.textContent = detailLabel;
        }
        feedbackElement.dataset.snapKind = feedback.kind;
        feedbackElement.setAttribute('aria-label', feedback.label);
        feedbackElement.style.left = `${feedback.x}px`;
        feedbackElement.style.top = `${feedback.y}px`;
        feedbackElement.style.transform = `translate(-50%, -100%) scale(${feedback.scale})`;
        feedbackElement.classList.add('is-visible');
        feedbackElement.setAttribute('aria-hidden', 'false');
      } else {
        feedbackElement.classList.remove('is-visible');
        feedbackElement.setAttribute('aria-hidden', 'true');
        feedbackElement.removeAttribute('aria-label');
      }
    }
  }, []);

  const clearSnapGuidePreview = useCallback(() => {
    const elements = snapGuideElementByAxisRef.current;
    if (elements.vertical) {
      elements.vertical.style.display = 'none';
    }
    if (elements.horizontal) {
      elements.horizontal.style.display = 'none';
    }
    snapFeedbackElementRef.current?.classList.remove('is-visible');
    snapFeedbackElementRef.current?.setAttribute('aria-hidden', 'true');
  }, []);

  const applyNodePreviewPositions = useCallback((
    previewPositions: Map<string, CanvasPoint>,
    changedIds?: Set<string>,
    options?: { syncEdges?: boolean; syncRaster?: boolean; syncEdgeHitPath?: boolean },
  ) => {
    previewPositionsRef.current = previewPositions;
    previewPositions.forEach((position, id) => {
      const element = nodeElementByIdRef.current.get(id);
      if (element) {
        element.style.transform = `translate3d(${position.x}px, ${position.y}px, 0)`;
      }
    });
    applyAnnotationPreviewPositions(previewPositions);
    if (options?.syncRaster !== false) {
      requestCanvasRasterImageLayerDraw();
    }
    if (options?.syncEdges === false) {
      return;
    }
    syncConnectedEdgeDomPositions(changedIds ?? new Set(previewPositions.keys()), previewPositions, previewSizesRef.current, {
      syncHitPath: options?.syncEdgeHitPath,
    });
  }, [syncConnectedEdgeDomPositions]);

  const markDraggingNodes = useCallback((nodeIds: Iterable<string>) => {
    Array.from(nodeIds).forEach((id) => {
      const element = nodeElementByIdRef.current.get(id);
      if (!element) {
        return;
      }
      element.style.willChange = 'transform';
      element.classList.add('is-live-dragging');
    });
  }, []);

  const markMovingNodes = useCallback((nodeIds: Iterable<string>) => {
    const movingNodeIds = Array.from(nodeIds);
    dragGhostLayerRef.current?.remove();
    dragGhostLayerRef.current = null;
    dragGhostNodeIdsRef.current.clear();
    markDraggingNodes(movingNodeIds);
  }, [markDraggingNodes]);

  const clearDraggingNodes = useCallback(() => {
    nodeElementByIdRef.current.forEach((element) => {
      const wasDragging = element.classList.contains('is-live-dragging') || element.classList.contains('is-dragging');
      element.classList.remove('is-live-dragging', 'is-dragging');
      element.style.removeProperty('will-change');
      nodeCardElement(element)?.classList.remove('is-dragging-node', 'is-lightweight-drag-node');
      if (wasDragging) {
        element.classList.add('is-settling');
        window.setTimeout(() => {
          element.classList.remove('is-settling');
        }, 360);
      }
    });
    dragGhostLayerRef.current?.remove();
    dragGhostLayerRef.current = null;
    dragGhostNodeIdsRef.current.clear();
  }, []);
  const applyNodePreviewSizes = useCallback((previewSizes: Map<string, CanvasSize>) => {
    previewSizesRef.current = previewSizes;
    previewSizes.forEach((size, id) => {
      const element = nodeElementByIdRef.current.get(id);
      const card = element ? nodeCardElement(element) : null;
      const node = nodeByIdRef.current.get(id);
      if (card) {
        card.style.width = `${size.width}px`;
        if (node?.type === 'image') {
          card.style.height = `${size.height}px`;
        } else {
          card.style.minHeight = `${size.height}px`;
        }
      }
    });
    requestCanvasRasterImageLayerDraw();
    syncConnectedEdgeDomPositions(new Set(previewSizes.keys()), previewPositionsRef.current, previewSizes);
  }, [syncConnectedEdgeDomPositions]);

  const clearNodePreviewPositions = useCallback((options?: { resetDom?: boolean }) => {
    const previewPositions = previewPositionsRef.current;
    previewPositionsRef.current = null;
    if (!previewPositions?.size) {
      clearAnnotationPreviewPositions();
      return;
    }
    const movedIds = new Set(previewPositions.keys());
    clearAnnotationPreviewPositions(movedIds);
    if (!options?.resetDom) {
      return;
    }
    movedIds.forEach((id) => {
      const node = nodeByIdRef.current.get(id);
      const element = nodeElementByIdRef.current.get(id);
      if (node && element) {
        element.style.transform = `translate3d(${node.position.x}px, ${node.position.y}px, 0)`;
      }
    });
    requestCanvasRasterImageLayerDraw();
    syncConnectedEdgeDomPositions(movedIds, undefined, previewSizesRef.current);
  }, [syncConnectedEdgeDomPositions]);

  const clearNodePreviewSizes = useCallback((options?: { resetDom?: boolean }) => {
    const previewSizes = previewSizesRef.current;
    previewSizesRef.current = null;
    if (!previewSizes?.size || !options?.resetDom) {
      return;
    }
    const resizedIds = new Set(previewSizes.keys());
    resizedIds.forEach((id) => {
      const node = nodeByIdRef.current.get(id);
      const element = nodeElementByIdRef.current.get(id);
      const card = element ? nodeCardElement(element) : null;
      if (node && card) {
        card.style.width = `${node.size.width}px`;
        if (node.type === 'image') {
          card.style.height = `${node.size.height}px`;
        } else {
          card.style.minHeight = `${node.size.height}px`;
        }
      }
    });
    requestCanvasRasterImageLayerDraw();
    syncConnectedEdgeDomPositions(resizedIds, previewPositionsRef.current);
  }, [syncConnectedEdgeDomPositions]);

  useLayoutEffect(() => {
    const previewPositions = previewPositionsRef.current;
    const previewSizes = previewSizesRef.current;
    if (!previewPositions?.size && !previewSizes?.size) {
      return;
    }

    const changedIds = new Set<string>();
    previewPositions?.forEach((position, id) => {
      const element = nodeElementByIdRef.current.get(id);
      if (element) {
        element.style.transform = `translate3d(${position.x}px, ${position.y}px, 0)`;
        changedIds.add(id);
      }
    });
    if (previewPositions?.size) {
      applyAnnotationPreviewPositions(previewPositions);
    }
    previewSizes?.forEach((size, id) => {
      const element = nodeElementByIdRef.current.get(id);
      const card = element ? nodeCardElement(element) : null;
      const node = nodeByIdRef.current.get(id);
      if (card) {
        card.style.width = `${size.width}px`;
        if (node?.type === 'image') {
          card.style.height = `${size.height}px`;
        } else {
          card.style.minHeight = `${size.height}px`;
        }
        changedIds.add(id);
      }
    });

    if (changedIds.size) {
      requestCanvasRasterImageLayerDraw();
      syncConnectedEdgeDomPositions(changedIds, previewPositions, previewSizes);
    }
  });

  return {
    previewPositionsRef,
    previewSizesRef,
    applyViewportDom,
    applyNodePreviewPositions,
    applyNodePreviewSizes,
    applySelectionPreview,
    clearSelectionPreview,
    applyConnectionDraftPreview,
    clearConnectionDraftPreview,
    applySnapGuidePreview,
    clearSnapGuidePreview,
    clearNodePreviewPositions,
    clearNodePreviewSizes,
    markDraggingNodes,
    markMovingNodes,
    clearDraggingNodes,
    registerNodeElement,
    registerAnnotationFrameElement,
    registerEdgeElement,
    syncConnectedEdgeDomPositions,
    registerSelectionBoxElement,
    registerConnectionDraftElement,
    registerSnapGuideElement,
  };
}
