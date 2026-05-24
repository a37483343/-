import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { buildCanvasEdgeIndex, connectedEdgeIdsForNodes } from '../canvas/canvasEdgeIndex';
import type { CanvasEdgeData, CanvasNodeData, CanvasPoint, CanvasSize, CanvasViewport } from '../types';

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

interface ApplyViewportDomOptions {
  syncGrid?: boolean;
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
  const edgeElementByIdRef = useRef<Map<string, { visible?: SVGPathElement; hit?: SVGPathElement }>>(new Map());
  const edgeByIdRef = useRef(new Map(edges.map((edge) => [edge.id, edge])));
  const edgeIndexRef = useRef(buildCanvasEdgeIndex(edges));
  const selectionBoxElementRef = useRef<HTMLDivElement | null>(null);
  const connectionDraftElementRef = useRef<SVGPathElement | null>(null);
  const snapGuideElementByAxisRef = useRef<{ vertical?: HTMLDivElement | null; horizontal?: HTMLDivElement | null }>({});
  const previewPositionsRef = useRef<Map<string, CanvasPoint> | null>(null);
  const previewSizesRef = useRef<Map<string, CanvasSize> | null>(null);
  const nodeByIdRef = useRef(new Map(nodes.map((node) => [node.id, node])));
  const edgesRef = useRef(edges);

  useEffect(() => {
    nodeByIdRef.current = new Map(nodes.map((node) => [node.id, node]));
  }, [nodes]);

  useEffect(() => {
    edgesRef.current = edges;
    edgeByIdRef.current = new Map(edges.map((edge) => [edge.id, edge]));
    edgeIndexRef.current = buildCanvasEdgeIndex(edges);
  }, [edges]);

  const applyViewportDom = useCallback((nextViewport: CanvasViewport, options?: ApplyViewportDomOptions) => {
    if (worldRef.current) {
      worldRef.current.style.transform = `translate3d(${nextViewport.x}px, ${nextViewport.y}px, 0) scale(${nextViewport.zoom})`;
    }
    if (options?.syncGrid === false) {
      return;
    }
    if (gridRef.current) {
      gridRef.current.style.setProperty('--grid-x', `${nextViewport.x}px`);
      gridRef.current.style.setProperty('--grid-y', `${nextViewport.y}px`);
      gridRef.current.style.setProperty('--grid-size', `${Math.max(18, Math.round(32 * nextViewport.zoom))}px`);
    }
  }, [gridRef, worldRef]);

  const registerNodeElement = useCallback((nodeId: string, element: HTMLDivElement | null) => {
    if (element) {
      nodeElementByIdRef.current.set(nodeId, element);
      return;
    }
    nodeElementByIdRef.current.delete(nodeId);
  }, []);

  const registerEdgeElement = useCallback((edgeId: string, kind: 'visible' | 'hit', element: SVGPathElement | null) => {
    const current = edgeElementByIdRef.current.get(edgeId) ?? {};
    if (element) {
      edgeElementByIdRef.current.set(edgeId, { ...current, [kind]: element });
      return;
    }
    const next = { ...current, [kind]: undefined };
    if (next.visible || next.hit) {
      edgeElementByIdRef.current.set(edgeId, next);
    } else {
      edgeElementByIdRef.current.delete(edgeId);
    }
  }, []);

  const updateEdgeDomPath = useCallback((edgeId: string, pathD: string) => {
    const elements = edgeElementByIdRef.current.get(edgeId);
    elements?.visible?.setAttribute('d', pathD);
    elements?.hit?.setAttribute('d', pathD);
  }, []);

  const nodeWithPreviewState = useCallback((
    node: CanvasNodeData,
    previewPositions?: Map<string, CanvasPoint> | null,
    previewSizes?: Map<string, CanvasSize> | null,
  ) => {
    const position = previewPositions?.get(node.id);
    const size = previewSizes?.get(node.id);
    return position || size ? { ...node, position: position ?? node.position, size: size ?? node.size } : node;
  }, []);

  function nodeCardElement(nodeElement: HTMLDivElement) {
    return nodeElement.querySelector<HTMLElement>('.canvas-node');
  }

  const syncConnectedEdgeDomPositions = useCallback((
    changedIds: Set<string>,
    previewPositions?: Map<string, CanvasPoint> | null,
    previewSizes?: Map<string, CanvasSize> | null,
  ) => {
    connectedEdgeIdsForNodes(edgeIndexRef.current, changedIds).forEach((edgeId) => {
      const edge = edgeByIdRef.current.get(edgeId);
      if (!edge) {
        return;
      }
      const from = nodeByIdRef.current.get(edge.fromNodeId);
      const to = nodeByIdRef.current.get(edge.toNodeId);
      if (!from || !to) {
        return;
      }
      const pathD = edgePath(
        nodeHandlePoint(nodeWithPreviewState(from, previewPositions, previewSizes), edge.fromHandle),
        nodeHandlePoint(nodeWithPreviewState(to, previewPositions, previewSizes), edge.toHandle),
      );
      updateEdgeDomPath(edge.id, pathD);
    });
  }, [edgePath, nodeHandlePoint, nodeWithPreviewState, updateEdgeDomPath]);

  const registerSelectionBoxElement = useCallback((element: HTMLDivElement | null) => {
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

  const markDragSourceNodes = useCallback((nodeIds: Iterable<string>) => {
    Array.from(nodeIds).forEach((id) => {
      const element = nodeElementByIdRef.current.get(id);
      if (!element) {
        return;
      }
      element.classList.add('is-drag-source-hidden');
      nodeCardElement(element)?.classList.add('is-drag-source-node');
    });
  }, []);

  const clearDragSourceNodes = useCallback(() => {
    nodeElementByIdRef.current.forEach((element) => {
      element.classList.remove('is-drag-source-hidden');
      nodeCardElement(element)?.classList.remove('is-drag-source-node');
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
    syncConnectedEdgeDomPositions(new Set(previewSizes.keys()), previewPositionsRef.current, previewSizes);
  }, [syncConnectedEdgeDomPositions]);

  const clearNodePreviewPositions = useCallback((options?: { resetDom?: boolean }) => {
    const previewPositions = previewPositionsRef.current;
    previewPositionsRef.current = null;
    if (!previewPositions?.size || !options?.resetDom) {
      return;
    }
    const movedIds = new Set(previewPositions.keys());
    movedIds.forEach((id) => {
      const node = nodeByIdRef.current.get(id);
      const element = nodeElementByIdRef.current.get(id);
      if (node && element) {
        element.style.transform = `translate3d(${node.position.x}px, ${node.position.y}px, 0)`;
      }
    });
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
    markDragSourceNodes,
    clearDragSourceNodes,
    registerNodeElement,
    registerEdgeElement,
    registerSelectionBoxElement,
    registerConnectionDraftElement,
    registerSnapGuideElement,
  };
}
