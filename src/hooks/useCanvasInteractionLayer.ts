import { useCallback, useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import type { CanvasEdgeData, CanvasNodeData, CanvasPoint, CanvasSize, CanvasViewport } from '../types';

export type CanvasSnapGuide =
  | { axis: 'vertical'; x: number; from: number; to: number }
  | { axis: 'horizontal'; y: number; from: number; to: number };

interface CanvasInteractionLayerOptions {
  worldRef: RefObject<HTMLDivElement | null>;
  gridRef: RefObject<HTMLDivElement | null>;
  nodes: CanvasNodeData[];
  edges: CanvasEdgeData[];
  snapGuides: CanvasSnapGuide[];
  setSnapGuides: (guides: CanvasSnapGuide[]) => void;
  nodeHandlePoint: (node: CanvasNodeData, handle: CanvasEdgeData['fromHandle']) => CanvasPoint;
  edgePath: (from: CanvasPoint, to: CanvasPoint) => string;
}

function sameSnapGuides(a: CanvasSnapGuide[], b: CanvasSnapGuide[]) {
  if (a === b) {
    return true;
  }
  if (a.length !== b.length) {
    return false;
  }
  return a.every((guide, index) => {
    const next = b[index];
    if (guide.axis !== next.axis) {
      return false;
    }
    return guide.axis === 'vertical'
      ? next.axis === 'vertical' && guide.x === next.x && guide.from === next.from && guide.to === next.to
      : next.axis === 'horizontal' && guide.y === next.y && guide.from === next.from && guide.to === next.to;
  });
}

export function useCanvasInteractionLayer({
  worldRef,
  gridRef,
  nodes,
  edges,
  snapGuides,
  setSnapGuides,
  nodeHandlePoint,
  edgePath,
}: CanvasInteractionLayerOptions) {
  const nodeElementByIdRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const edgeElementByIdRef = useRef<Map<string, { visible?: SVGPathElement; hit?: SVGPathElement }>>(new Map());
  const previewPositionsRef = useRef<Map<string, CanvasPoint> | null>(null);
  const previewSizesRef = useRef<Map<string, CanvasSize> | null>(null);
  const nodeByIdRef = useRef(new Map(nodes.map((node) => [node.id, node])));
  const edgesRef = useRef(edges);
  const snapGuidesRef = useRef(snapGuides);

  useEffect(() => {
    nodeByIdRef.current = new Map(nodes.map((node) => [node.id, node]));
  }, [nodes]);

  useEffect(() => {
    edgesRef.current = edges;
  }, [edges]);

  useEffect(() => {
    snapGuidesRef.current = snapGuides;
  }, [snapGuides]);

  const applyViewportDom = useCallback((nextViewport: CanvasViewport) => {
    if (worldRef.current) {
      worldRef.current.style.transform = `translate3d(${nextViewport.x}px, ${nextViewport.y}px, 0) scale(${nextViewport.zoom})`;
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

  const updateSnapGuides = useCallback((nextGuides: CanvasSnapGuide[]) => {
    if (sameSnapGuides(snapGuidesRef.current, nextGuides)) {
      return;
    }
    snapGuidesRef.current = nextGuides;
    setSnapGuides(nextGuides);
  }, [setSnapGuides]);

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
    edgesRef.current.forEach((edge) => {
      if (!changedIds.has(edge.fromNodeId) && !changedIds.has(edge.toNodeId)) {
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

  const applyNodePreviewPositions = useCallback((previewPositions: Map<string, CanvasPoint>) => {
    previewPositionsRef.current = previewPositions;
    previewPositions.forEach((position, id) => {
      const element = nodeElementByIdRef.current.get(id);
      if (element) {
        element.style.transform = `translate3d(${position.x}px, ${position.y}px, 0)`;
      }
    });
    syncConnectedEdgeDomPositions(new Set(previewPositions.keys()), previewPositions, previewSizesRef.current);
  }, [syncConnectedEdgeDomPositions]);

  const applyNodePreviewSizes = useCallback((previewSizes: Map<string, CanvasSize>) => {
    previewSizesRef.current = previewSizes;
    previewSizes.forEach((size, id) => {
      const element = nodeElementByIdRef.current.get(id);
      const card = element ? nodeCardElement(element) : null;
      if (card) {
        card.style.width = `${size.width}px`;
        card.style.minHeight = `${size.height}px`;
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
        card.style.minHeight = `${node.size.height}px`;
      }
    });
    syncConnectedEdgeDomPositions(resizedIds, previewPositionsRef.current);
  }, [syncConnectedEdgeDomPositions]);

  return {
    previewPositionsRef,
    previewSizesRef,
    applyViewportDom,
    applyNodePreviewPositions,
    applyNodePreviewSizes,
    clearNodePreviewPositions,
    clearNodePreviewSizes,
    registerNodeElement,
    registerEdgeElement,
    updateSnapGuides,
  };
}
