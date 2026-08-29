import type { CanvasEdgeData, CanvasNodeData, CanvasNodeType } from '../../types';
import { minSizeForInteractionNode } from '../features/interaction/canvasInteractionSession';

export interface LayoutDiagnosticIssue {
  id: string;
  type: 'overlap' | 'too-close' | 'abnormal-edge' | 'orphaned' | 'oversized' | 'crossing-edges';
  severity: 'error' | 'warning' | 'info';
  nodeIds: string[];
  edgeIds?: string[];
  message: string;
  rect?: { x: number; y: number; width: number; height: number };
}

export interface LayoutDiagnosticReport {
  issues: LayoutDiagnosticIssue[];
  overlapCount: number;
  tooCloseCount: number;
  abnormalEdgeCount: number;
  orphanedCount: number;
  oversizedCount: number;
  crossingEdgesCount: number;
  totalIssues: number;
}

function getNodeBounds(node: CanvasNodeData): { x: number; y: number; width: number; height: number; right: number; bottom: number } {
  const min = minSizeForInteractionNode(node.type);
  const width = Math.max(min.width, node.size?.width ?? min.width);
  const height = Math.max(min.height, node.size?.height ?? min.height);
  const x = node.position?.x ?? 0;
  const y = node.position?.y ?? 0;
  return { x, y, width, height, right: x + width, bottom: y + height };
}

function doSegmentsIntersect(
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  p3: { x: number; y: number },
  p4: { x: number; y: number },
): boolean {
  const ccw = (a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }) =>
    (c.y - a.y) * (b.x - a.x) > (b.y - a.y) * (c.x - a.x);
  return ccw(p1, p3, p4) !== ccw(p2, p3, p4) && ccw(p1, p2, p3) !== ccw(p1, p2, p4);
}

/**
 * Real-time detection of layout issues:
 * 1. Overlapping nodes (🔴 严重问题: error)
 * 2. Abnormal/broken edges (🔴 严重问题: error)
 * 3. Nodes too close (< 60px) (🟡 体验问题: warning)
 * 4. Crossing edges (🟡 体验问题: warning)
 * 5. Disconnected orphan nodes (🟢 建议优化: info)
 * 6. Oversized nodes (🟢 建议优化: info)
 */
export function detectLayoutIssues(
  nodes: CanvasNodeData[],
  edges: CanvasEdgeData[],
): LayoutDiagnosticReport {
  const issues: LayoutDiagnosticIssue[] = [];
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const connectedNodeIds = new Set<string>();

  // 1. Check edges (broken endpoints & self loops)
  for (const edge of edges) {
    const fromExists = nodeMap.has(edge.fromNodeId);
    const toExists = nodeMap.has(edge.toNodeId);

    if (!fromExists || !toExists) {
      issues.push({
        id: `edge-broken-${edge.id}`,
        type: 'abnormal-edge',
        severity: 'error',
        nodeIds: [edge.fromNodeId, edge.toNodeId].filter((id) => nodeMap.has(id)),
        edgeIds: [edge.id],
        message: `连线端点失效（${!fromExists ? '起点不存在' : '终点不存在'}）`,
      });
    } else {
      connectedNodeIds.add(edge.fromNodeId);
      connectedNodeIds.add(edge.toNodeId);

      if (edge.fromNodeId === edge.toNodeId) {
        issues.push({
          id: `edge-self-${edge.id}`,
          type: 'abnormal-edge',
          severity: 'warning',
          nodeIds: [edge.fromNodeId],
          edgeIds: [edge.id],
          message: `节点「${nodeMap.get(edge.fromNodeId)?.title || '未知'}」存在自环连线`,
        });
      }
    }
  }

  // 2. Check node collisions, tight distances, and oversized dimensions
  const MIN_HORIZONTAL_SAFE_DISTANCE = 60;
  const MIN_VERTICAL_SAFE_DISTANCE = 40;
  const MAX_NODE_WIDTH = 580;
  const MAX_NODE_HEIGHT = 580;

  for (let i = 0; i < nodes.length; i++) {
    const nodeA = nodes[i];
    const bA = getNodeBounds(nodeA);

    // Check oversized
    if (bA.width > MAX_NODE_WIDTH || bA.height > MAX_NODE_HEIGHT) {
      issues.push({
        id: `oversized-${nodeA.id}`,
        type: 'oversized',
        severity: 'info',
        nodeIds: [nodeA.id],
        message: `节点「${nodeA.title || nodeA.type}」尺寸过大 (${Math.round(bA.width)}×${Math.round(bA.height)}px)，建议适当收缩`,
      });
    }

    // Check orphan nodes (if canvas has edges and multiple nodes)
    if (edges.length > 0 && nodes.length > 2 && !connectedNodeIds.has(nodeA.id)) {
      issues.push({
        id: `orphan-${nodeA.id}`,
        type: 'orphaned',
        severity: 'info',
        nodeIds: [nodeA.id],
        message: `独立孤立节点「${nodeA.title || nodeA.type}」未接入任何 Flow 连线`,
      });
    }

    for (let j = i + 1; j < nodes.length; j++) {
      const nodeB = nodes[j];
      const bB = getNodeBounds(nodeB);

      // Check overlap
      const overlapX = Math.max(0, Math.min(bA.right, bB.right) - Math.max(bA.x, bB.x));
      const overlapY = Math.max(0, Math.min(bA.bottom, bB.bottom) - Math.max(bA.y, bB.y));

      if (overlapX > 0 && overlapY > 0) {
        const overlapRect = {
          x: Math.max(bA.x, bB.x),
          y: Math.max(bA.y, bB.y),
          width: overlapX,
          height: overlapY,
        };
        issues.push({
          id: `overlap-${nodeA.id}-${nodeB.id}`,
          type: 'overlap',
          severity: 'error',
          nodeIds: [nodeA.id, nodeB.id],
          message: `节点「${nodeA.title || nodeA.type}」与「${nodeB.title || nodeB.type}」发生重叠 (${Math.round(overlapX)}×${Math.round(overlapY)}px)`,
          rect: overlapRect,
        });
      } else {
        // Check if too close
        const horizontalDistance = Math.max(0, Math.max(bA.x, bB.x) - Math.min(bA.right, bB.right));
        const verticalDistance = Math.max(0, Math.max(bA.y, bB.y) - Math.min(bA.bottom, bB.bottom));

        const isVerticallyAligned = bA.bottom > bB.y && bA.y < bB.bottom;
        const isHorizontallyAligned = bA.right > bB.x && bA.x < bB.right;

        if (
          (isVerticallyAligned && horizontalDistance < MIN_HORIZONTAL_SAFE_DISTANCE) ||
          (isHorizontallyAligned && verticalDistance < MIN_VERTICAL_SAFE_DISTANCE)
        ) {
          issues.push({
            id: `too-close-${nodeA.id}-${nodeB.id}`,
            type: 'too-close',
            severity: 'warning',
            nodeIds: [nodeA.id, nodeB.id],
            message: `节点「${nodeA.title || nodeA.type}」与「${nodeB.title || nodeB.type}」间距过窄 (${Math.round(Math.min(horizontalDistance, verticalDistance))}px)，排版拥挤`,
          });
        }
      }
    }
  }

  // 3. Check edge crossings
  for (let i = 0; i < edges.length; i++) {
    const e1 = edges[i];
    const n1A = nodeMap.get(e1.fromNodeId);
    const n1B = nodeMap.get(e1.toNodeId);
    if (!n1A || !n1B || e1.fromNodeId === e1.toNodeId) continue;

    const p1A = { x: n1A.position.x + (n1A.size?.width ?? 300), y: n1A.position.y + 60 };
    const p1B = { x: n1B.position.x, y: n1B.position.y + 60 };

    for (let j = i + 1; j < edges.length; j++) {
      const e2 = edges[j];
      const n2A = nodeMap.get(e2.fromNodeId);
      const n2B = nodeMap.get(e2.toNodeId);
      if (!n2A || !n2B || e2.fromNodeId === e2.toNodeId) continue;
      if (e1.fromNodeId === e2.fromNodeId || e1.toNodeId === e2.toNodeId) continue;

      const p2A = { x: n2A.position.x + (n2A.size?.width ?? 300), y: n2A.position.y + 60 };
      const p2B = { x: n2B.position.x, y: n2B.position.y + 60 };

      if (doSegmentsIntersect(p1A, p1B, p2A, p2B)) {
        issues.push({
          id: `crossing-${e1.id}-${e2.id}`,
          type: 'crossing-edges',
          severity: 'warning',
          nodeIds: [n1A.id, n1B.id, n2A.id, n2B.id],
          edgeIds: [e1.id, e2.id],
          message: `连线发生交叉，影响 Flow 流程清晰度`,
        });
      }
    }
  }

  const overlapCount = issues.filter((i) => i.type === 'overlap').length;
  const tooCloseCount = issues.filter((i) => i.type === 'too-close').length;
  const abnormalEdgeCount = issues.filter((i) => i.type === 'abnormal-edge').length;
  const orphanedCount = issues.filter((i) => i.type === 'orphaned').length;
  const oversizedCount = issues.filter((i) => i.type === 'oversized').length;
  const crossingEdgesCount = issues.filter((i) => i.type === 'crossing-edges').length;

  return {
    issues,
    overlapCount,
    tooCloseCount,
    abnormalEdgeCount,
    orphanedCount,
    oversizedCount,
    crossingEdgesCount,
    totalIssues: issues.length,
  };
}

/**
 * Standard default stage layer assignment for visual flow consistency.
 */
function defaultLayerForNodeType(type: CanvasNodeType): number {
  switch (type) {
    case 'api':
      return 0;
    case 'prompt':
    case 'text':
    case 'text-organize':
      return 1;
    case 'model-call':
    case 'generator':
    case 'agent':
    case 'ecommerce-poster':
      return 2;
    case 'image':
    case 'video':
    case 'result':
      return 3;
    default:
      return 1;
  }
}

export interface AutoLayoutOptions {
  horizontalGap?: number;
  verticalGap?: number;
  originX?: number;
  originY?: number;
}

/**
 * Topological / Layer-based Auto Layout:
 * 1. Assigns nodes to sequential Flow columns (Layer 0: Inputs -> Layer 1: Transformation -> Layer 2: Output/Previews).
 * 2. Positions columns with non-overlapping horizontal margins (100px+).
 * 3. Aligns vertical center and resolves vertical collision per layer.
 * 4. Minimizes edge crossings by sorting layer items according to parent source order.
 */
export function calculateAutoLayout(
  nodes: CanvasNodeData[],
  edges: CanvasEdgeData[],
  options: AutoLayoutOptions = {},
): Array<{ id: string; x: number; y: number }> {
  if (nodes.length === 0) return [];

  const horizontalGap = options.horizontalGap ?? 120;
  const verticalGap = options.verticalGap ?? 64;
  const originX = options.originX ?? 100;
  const originY = options.originY ?? 140;

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const inDegreeMap = new Map<string, number>();
  const outgoingMap = new Map<string, string[]>();
  const incomingMap = new Map<string, string[]>();

  for (const node of nodes) {
    inDegreeMap.set(node.id, 0);
    outgoingMap.set(node.id, []);
    incomingMap.set(node.id, []);
  }

  for (const edge of edges) {
    if (nodeMap.has(edge.fromNodeId) && nodeMap.has(edge.toNodeId)) {
      inDegreeMap.set(edge.toNodeId, (inDegreeMap.get(edge.toNodeId) ?? 0) + 1);
      outgoingMap.get(edge.fromNodeId)?.push(edge.toNodeId);
      incomingMap.get(edge.toNodeId)?.push(edge.fromNodeId);
    }
  }

  // 1. Calculate layer for each node
  const layerMap = new Map<string, number>();

  // Use graph topological depth first
  function computeDepth(nodeId: string, visited = new Set<string>()): number {
    if (visited.has(nodeId)) return 0;
    visited.add(nodeId);

    const parents = incomingMap.get(nodeId) ?? [];
    if (parents.length === 0) {
      const node = nodeMap.get(nodeId);
      return node ? defaultLayerForNodeType(node.type) : 0;
    }

    let maxParentDepth = 0;
    for (const parentId of parents) {
      maxParentDepth = Math.max(maxParentDepth, computeDepth(parentId, new Set(visited)));
    }
    return maxParentDepth + 1;
  }

  for (const node of nodes) {
    const depth = computeDepth(node.id);
    layerMap.set(node.id, depth);
  }

  // Group nodes by layer
  const layers: CanvasNodeData[][] = [];
  for (const node of nodes) {
    const layerIdx = layerMap.get(node.id) ?? 0;
    while (layers.length <= layerIdx) {
      layers.push([]);
    }
    layers[layerIdx].push(node);
  }

  // Filter out empty layers
  const populatedLayers = layers.filter((l) => l.length > 0);

  // 2. Sort nodes within each layer to minimize edge crossings
  for (let l = 1; l < populatedLayers.length; l++) {
    const prevLayer = populatedLayers[l - 1];
    const prevPosMap = new Map(prevLayer.map((n, idx) => [n.id, idx]));

    populatedLayers[l].sort((a, b) => {
      const parentsA = incomingMap.get(a.id) ?? [];
      const parentsB = incomingMap.get(b.id) ?? [];

      const avgA = parentsA.length > 0
        ? parentsA.reduce((sum, p) => sum + (prevPosMap.get(p) ?? 0), 0) / parentsA.length
        : 999;
      const avgB = parentsB.length > 0
        ? parentsB.reduce((sum, p) => sum + (prevPosMap.get(p) ?? 0), 0) / parentsB.length
        : 999;

      return avgA - avgB;
    });
  }

  // 3. Compute coordinates column by column
  const positions: Array<{ id: string; x: number; y: number }> = [];
  let currentX = originX;

  // Find max layer height to center smaller columns vertically
  const layerDimensions = populatedLayers.map((layerNodes) => {
    let maxWidth = 0;
    let totalHeight = 0;
    const heights = layerNodes.map((node) => {
      const b = getNodeBounds(node);
      maxWidth = Math.max(maxWidth, b.width);
      totalHeight += b.height;
      return b.height;
    });
    totalHeight += Math.max(0, layerNodes.length - 1) * verticalGap;
    return { maxWidth, totalHeight, heights };
  });

  const maxTotalHeight = Math.max(...layerDimensions.map((d) => d.totalHeight), 300);

  for (let l = 0; l < populatedLayers.length; l++) {
    const layerNodes = populatedLayers[l];
    const { maxWidth, totalHeight, heights } = layerDimensions[l];

    // Center this column vertically relative to maxTotalHeight
    let currentY = originY + Math.max(0, (maxTotalHeight - totalHeight) / 2);

    for (let i = 0; i < layerNodes.length; i++) {
      const node = layerNodes[i];
      const b = getNodeBounds(node);

      // Center node horizontally within this column
      const nodeX = Math.round(currentX + (maxWidth - b.width) / 2);
      const nodeY = Math.round(currentY);

      positions.push({ id: node.id, x: nodeX, y: nodeY });
      currentY += heights[i] + verticalGap;
    }

    currentX += maxWidth + horizontalGap;
  }

  return positions;
}
