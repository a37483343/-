import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { useEdgeDomUpdater } from '../canvas/hooks/useEdgeDomUpdater';
import { useCanvasViewport } from '../canvas/hooks/useCanvasViewport';
import { requestCanvasRasterImageLayerDraw } from '../canvas/image-layer/rasterImageEvents';
import type { CanvasEdgeData, CanvasNodeData, CanvasPoint, CanvasSize } from '../types';

export type CanvasSnapGuide =
  | { axis: 'vertical'; x: number; from: number; to: number }
  | { axis: 'horizontal'; y: number; from: number; to: number };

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
  const selectionBoxElementRef = useRef<HTMLDivElement | null>(null);
  const connectionDraftElementRef = useRef<SVGPathElement | null>(null);
  const snapGuideElementByAxisRef = useRef<{ vertical?: HTMLDivElement | null; horizontal?: HTMLDivElement | null }>({});
  const previewPositionsRef = useRef<Map<string, CanvasPoint> | null>(null);
  const previewSizesRef = useRef<Map<string, CanvasSize> | null>(null);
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

  const syncEdgeDomPathsDirect = useCallback((
    edgeIds: string[],
    previewPositions?: Map<string, CanvasPoint> | null,
    previewSizes?: Map<string, CanvasSize> | null,
  ) => {
    const worldElement = worldRef.current;
    if (!worldElement || !edgeIds.length) {
      return 0;
    }

    const requestedEdgeIds = new Set(edgeIds);
    let updated = 0;
    edgesRef.current.forEach((edge) => {
      if (!requestedEdgeIds.has(edge.id)) {
        return;
      }
      const from = nodeByIdRef.current.get(edge.fromNodeId);
      const to = nodeByIdRef.current.get(edge.toNodeId);
      if (!from || !to) {
        return;
      }
      const fromPosition = previewPositions?.get(from.id);
      const toPosition = previewPositions?.get(to.id);
      const fromSize = previewSizes?.get(from.id);
      const toSize = previewSizes?.get(to.id);
      const fromNode = fromPosition || fromSize
        ? { ...from, position: fromPosition ?? from.position, size: fromSize ?? from.size }
        : from;
      const toNode = toPosition || toSize
        ? { ...to, position: toPosition ?? to.position, size: toSize ?? to.size }
        : to;
      const pathD = edgePath(
        nodeHandlePoint(fromNode, edge.fromHandle),
        nodeHandlePoint(toNode, edge.toHandle),
      );
      worldElement.querySelectorAll<SVGPathElement>(`path[data-edge-id="${edge.id}"]`).forEach((element) => {
        element.setAttribute('d', pathD);
        updated += 1;
      });
    });
    return updated;
  }, [edgePath, nodeHandlePoint, worldRef]);

  const syncConnectedEdgeDomPositions = useCallback((
    changedIds: Set<string>,
    previewPositions?: Map<string, CanvasPoint> | null,
    previewSizes?: Map<string, CanvasSize> | null,
  ) => {
    const connectedEdgeIds = edgesRef.current
      .filter((edge) => changedIds.has(edge.fromNodeId) || changedIds.has(edge.toNodeId))
      .map((edge) => edge.id);
    const updated = syncConnectedEdgeDomPositionsBase(changedIds, previewPositions, previewSizes);
    const directUpdated = syncEdgeDomPathsDirect(connectedEdgeIds, previewPositions, previewSizes);
    if (updated > 0 || directUpdated > 0 || !changedIds.size) {
      return updated + directUpdated;
    }

    return connectedEdgeIds.length
      ? syncEdgeDomPositions(connectedEdgeIds, previewPositions, previewSizes)
      : 0;
  }, [syncConnectedEdgeDomPositionsBase, syncEdgeDomPathsDirect, syncEdgeDomPositions]);

  const registerNodeElement = useCallback((nodeId: string, element: HTMLDivElement | null) => {
    if (element) {
      nodeElementByIdRef.current.set(nodeId, element);
      return;
    }
    nodeElementByIdRef.current.delete(nodeId);
  }, []);

  function nodeCardElement(nodeElement: HTMLDivElement) {
    return nodeElement.querySelector<HTMLElement>('.canvas-node');
  }

  function annotationFrameElementsForNode(nodeId: string) {
    const worldElement = worldRef.current;
    if (!worldElement) {
      return [];
    }
    return Array.from(worldElement.querySelectorAll<SVGSVGElement>('.canvas-annotation-frame'))
      .filter((element) => element.dataset.annotationNodeId === nodeId);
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
    const worldElement = worldRef.current;
    if (!worldElement) {
      return;
    }
    worldElement.querySelectorAll<SVGSVGElement>('.canvas-annotation-frame').forEach((element) => {
      const nodeId = element.dataset.annotationNodeId;
      if (!nodeId || (nodeIds && !nodeIds.has(nodeId))) {
        return;
      }
      element.style.transform = '';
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
    applySelectionBoxChrome(element);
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

  const applySnapGuidePreview = useCallback((guides: CanvasSnapGuide[]) => {
    const vertical = guides.find((guide) => guide.axis === 'vertical');
    const horizontal = guides.find((guide) => guide.axis === 'horizontal');
    const verticalElement = snapGuideElementByAxisRef.current.vertical;
    const horizontalElement = snapGuideElementByAxisRef.current.horizontal;

    if (verticalElement) {
      if (vertical) {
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
        horizontalElement.style.display = 'block';
        horizontalElement.style.left = `${horizontal.from}px`;
        horizontalElement.style.top = `${horizontal.y}px`;
        horizontalElement.style.width = `${Math.max(1, horizontal.to - horizontal.from)}px`;
      } else {
        horizontalElement.style.display = 'none';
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
  }, []);

  const applyNodePreviewPositions = useCallback((
    previewPositions: Map<string, CanvasPoint>,
    changedIds?: Set<string>,
    options?: { syncEdges?: boolean },
  ) => {
    previewPositionsRef.current = previewPositions;
    previewPositions.forEach((position, id) => {
      const element = nodeElementByIdRef.current.get(id);
      if (element) {
        element.style.transform = `translate3d(${position.x}px, ${position.y}px, 0)`;
      }
    });
    applyAnnotationPreviewPositions(previewPositions);
    requestCanvasRasterImageLayerDraw();
    if (options?.syncEdges === false) {
      return;
    }
    syncConnectedEdgeDomPositions(changedIds ?? new Set(previewPositions.keys()), previewPositions, previewSizesRef.current);
  }, [syncConnectedEdgeDomPositions]);

  const markDraggingNodes = useCallback((nodeIds: Iterable<string>) => {
    Array.from(nodeIds).forEach((id) => {
      const element = nodeElementByIdRef.current.get(id);
      if (!element) {
        return;
      }
      element.classList.add('is-dragging');
      nodeCardElement(element)?.classList.add('is-dragging-node');
    });
  }, []);

  const clearDraggingNodes = useCallback(() => {
    nodeElementByIdRef.current.forEach((element) => {
      element.classList.remove('is-dragging');
      nodeCardElement(element)?.classList.remove('is-dragging-node');
    });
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
    clearDraggingNodes,
    registerNodeElement,
    registerEdgeElement,
    syncConnectedEdgeDomPositions,
    registerSelectionBoxElement,
    registerConnectionDraftElement,
    registerSnapGuideElement,
  };
}
