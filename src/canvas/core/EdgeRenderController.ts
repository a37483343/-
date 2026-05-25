import { buildCanvasEdgeIndex, connectedEdgeIdsForNodes, type CanvasEdgeIndex } from '../canvasEdgeIndex';
import type { CanvasEdgeData, CanvasNodeData, CanvasPoint, CanvasSize } from '../../types';
import { recordCanvasDiagnosticEvent, timeCanvasPerf } from '../../utils/canvasPerf';

type EdgePathElementKind = 'visible' | 'hit';

interface EdgePathElements {
  visible?: SVGPathElement;
  hit?: SVGPathElement;
}

export interface EdgeRenderControllerOptions {
  nodeHandlePoint: (node: CanvasNodeData, handle: CanvasEdgeData['fromHandle']) => CanvasPoint;
  edgePath: (from: CanvasPoint, to: CanvasPoint) => string;
}

export class EdgeRenderController {
  private nodesById = new Map<string, CanvasNodeData>();
  private edgesById = new Map<string, CanvasEdgeData>();
  private edgeIndex: CanvasEdgeIndex = new Map();
  private edgeElementsById = new Map<string, EdgePathElements>();
  private nodeHandlePoint: EdgeRenderControllerOptions['nodeHandlePoint'];
  private edgePath: EdgeRenderControllerOptions['edgePath'];

  constructor(options: EdgeRenderControllerOptions) {
    this.nodeHandlePoint = options.nodeHandlePoint;
    this.edgePath = options.edgePath;
  }

  setGeometry(options: EdgeRenderControllerOptions) {
    this.nodeHandlePoint = options.nodeHandlePoint;
    this.edgePath = options.edgePath;
  }

  setGraph(nodes: CanvasNodeData[], edges: CanvasEdgeData[]) {
    this.nodesById = new Map(nodes.map((node) => [node.id, node]));
    this.edgesById = new Map(edges.map((edge) => [edge.id, edge]));
    this.edgeIndex = buildCanvasEdgeIndex(edges);
  }

  setNodes(nodes: CanvasNodeData[]) {
    this.nodesById = new Map(nodes.map((node) => [node.id, node]));
  }

  setEdges(edges: CanvasEdgeData[]) {
    this.edgesById = new Map(edges.map((edge) => [edge.id, edge]));
    this.edgeIndex = buildCanvasEdgeIndex(edges);
  }

  registerEdgeElement(edgeId: string, kind: EdgePathElementKind, element: SVGPathElement | null) {
    const current = this.edgeElementsById.get(edgeId) ?? {};
    if (element) {
      this.edgeElementsById.set(edgeId, { ...current, [kind]: element });
      return;
    }

    const next = { ...current, [kind]: undefined };
    if (next.visible || next.hit) {
      this.edgeElementsById.set(edgeId, next);
      return;
    }

    this.edgeElementsById.delete(edgeId);
  }

  connectedEdgeIdsForNodes(nodeIds: Iterable<string>) {
    return connectedEdgeIdsForNodes(this.edgeIndex, nodeIds);
  }

  syncConnectedEdges(
    changedNodeIds: Set<string>,
    previewPositions?: Map<string, CanvasPoint> | null,
    previewSizes?: Map<string, CanvasSize> | null,
  ) {
    const edgeIds = this.connectedEdgeIdsForNodes(changedNodeIds);
    return this.syncEdges(edgeIds, previewPositions, previewSizes);
  }

  syncEdges(
    edgeIds: Iterable<string>,
    previewPositions?: Map<string, CanvasPoint> | null,
    previewSizes?: Map<string, CanvasSize> | null,
  ) {
    return timeCanvasPerf('edgeRender.syncConnectedEdges', () => {
      let updated = 0;
      for (const edgeId of edgeIds) {
        if (this.syncEdge(edgeId, previewPositions, previewSizes)) {
          updated += 1;
        }
      }
      recordCanvasDiagnosticEvent('edgeRender.syncConnectedEdges', { updated });
      return updated;
    });
  }

  private syncEdge(
    edgeId: string,
    previewPositions?: Map<string, CanvasPoint> | null,
    previewSizes?: Map<string, CanvasSize> | null,
  ) {
    const edge = this.edgesById.get(edgeId);
    if (!edge) {
      return false;
    }

    const from = this.nodesById.get(edge.fromNodeId);
    const to = this.nodesById.get(edge.toNodeId);
    if (!from || !to) {
      return false;
    }

    const pathD = this.edgePath(
      this.nodeHandlePoint(this.nodeWithPreviewState(from, previewPositions, previewSizes), edge.fromHandle),
      this.nodeHandlePoint(this.nodeWithPreviewState(to, previewPositions, previewSizes), edge.toHandle),
    );
    const elements = this.edgeElementsById.get(edgeId);
    elements?.visible?.setAttribute('d', pathD);
    elements?.hit?.setAttribute('d', pathD);
    return Boolean(elements?.visible || elements?.hit);
  }

  private nodeWithPreviewState(
    node: CanvasNodeData,
    previewPositions?: Map<string, CanvasPoint> | null,
    previewSizes?: Map<string, CanvasSize> | null,
  ) {
    const position = previewPositions?.get(node.id);
    const size = previewSizes?.get(node.id);
    return position || size ? { ...node, position: position ?? node.position, size: size ?? node.size } : node;
  }
}
