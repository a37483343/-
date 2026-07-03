import { buildCanvasEdgeIndex, connectedEdgeIdsForNodes, type CanvasEdgeIndex } from '../canvasEdgeIndex';
import type { CanvasEdgeData, CanvasNodeData, CanvasPoint, CanvasSize } from '../../types';
import { recordCanvasDiagnosticEvent, timeCanvasPerf } from '../../utils/canvasPerf';

type EdgePathElementKind = 'visible' | 'hit';

interface EdgeSyncOptions {
  syncHitPath?: boolean;
}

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
    options?: EdgeSyncOptions,
  ) {
    const edgeIds = this.connectedEdgeIdsForNodes(changedNodeIds);
    return this.syncEdges(edgeIds, previewPositions, previewSizes, options);
  }

  syncEdges(
    edgeIds: Iterable<string>,
    previewPositions?: Map<string, CanvasPoint> | null,
    previewSizes?: Map<string, CanvasSize> | null,
    options?: EdgeSyncOptions,
  ) {
    return timeCanvasPerf('edgeRender.syncConnectedEdges', () => {
      let attempted = 0;
      let updated = 0;
      let updatedPaths = 0;
      for (const edgeId of edgeIds) {
        attempted += 1;
        const pathCount = this.syncEdge(edgeId, previewPositions, previewSizes, options);
        if (pathCount > 0) {
          updated += 1;
          updatedPaths += pathCount;
        }
      }
      recordCanvasDiagnosticEvent('edgeRender.syncConnectedEdges', {
        attempted,
        updated,
        updatedPaths,
        skipped: attempted - updated,
      });
      return updated;
    });
  }

  private syncEdge(
    edgeId: string,
    previewPositions?: Map<string, CanvasPoint> | null,
    previewSizes?: Map<string, CanvasSize> | null,
    options?: EdgeSyncOptions,
  ) {
    const edge = this.edgesById.get(edgeId);
    if (!edge) {
      return 0;
    }

    const elements = this.edgeElementsById.get(edgeId);
    if (!elements?.visible && !elements?.hit) {
      return 0;
    }

    const from = this.nodesById.get(edge.fromNodeId);
    const to = this.nodesById.get(edge.toNodeId);
    if (!from || !to) {
      return 0;
    }

    const pathD = this.edgePath(
      this.nodeHandlePoint(this.nodeWithPreviewState(from, previewPositions, previewSizes), edge.fromHandle),
      this.nodeHandlePoint(this.nodeWithPreviewState(to, previewPositions, previewSizes), edge.toHandle),
    );
    let updated = 0;
    if (elements.visible) {
      elements.visible.setAttribute('d', pathD);
      updated += 1;
    }
    if (options?.syncHitPath !== false && elements.hit) {
      elements.hit.setAttribute('d', pathD);
      updated += 1;
    }
    return updated;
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
