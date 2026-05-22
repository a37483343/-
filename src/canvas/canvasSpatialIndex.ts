import type { CanvasNodeData } from '../types';

export interface CanvasRectLike {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface CanvasSpatialIndex {
  queryRect: (rect: CanvasRectLike) => CanvasNodeData[];
  queryNear: (rect: CanvasRectLike, radius: number) => CanvasNodeData[];
}

const DEFAULT_BUCKET_SIZE = 640;

function nodeRect(node: CanvasNodeData): CanvasRectLike {
  return {
    left: node.position.x,
    top: node.position.y,
    right: node.position.x + node.size.width,
    bottom: node.position.y + node.size.height,
  };
}

function intersects(a: CanvasRectLike, b: CanvasRectLike) {
  return a.left <= b.right && a.right >= b.left && a.top <= b.bottom && a.bottom >= b.top;
}

function expanded(rect: CanvasRectLike, radius: number): CanvasRectLike {
  return {
    left: rect.left - radius,
    top: rect.top - radius,
    right: rect.right + radius,
    bottom: rect.bottom + radius,
  };
}

function bucketRange(rect: CanvasRectLike, bucketSize: number) {
  return {
    minX: Math.floor(rect.left / bucketSize),
    maxX: Math.floor(rect.right / bucketSize),
    minY: Math.floor(rect.top / bucketSize),
    maxY: Math.floor(rect.bottom / bucketSize),
  };
}

function bucketKey(x: number, y: number) {
  return `${x}:${y}`;
}

export function buildCanvasSpatialIndex(nodes: CanvasNodeData[], bucketSize = DEFAULT_BUCKET_SIZE): CanvasSpatialIndex {
  const buckets = new Map<string, CanvasNodeData[]>();
  const rectById = new Map<string, CanvasRectLike>();

  nodes.forEach((node) => {
    const rect = nodeRect(node);
    rectById.set(node.id, rect);
    const range = bucketRange(rect, bucketSize);
    for (let x = range.minX; x <= range.maxX; x += 1) {
      for (let y = range.minY; y <= range.maxY; y += 1) {
        const key = bucketKey(x, y);
        const bucket = buckets.get(key) ?? [];
        bucket.push(node);
        buckets.set(key, bucket);
      }
    }
  });

  function queryRect(rect: CanvasRectLike) {
    const range = bucketRange(rect, bucketSize);
    const seen = new Set<string>();
    const result: CanvasNodeData[] = [];

    for (let x = range.minX; x <= range.maxX; x += 1) {
      for (let y = range.minY; y <= range.maxY; y += 1) {
        buckets.get(bucketKey(x, y))?.forEach((node) => {
          if (seen.has(node.id)) {
            return;
          }
          seen.add(node.id);
          const nodeBounds = rectById.get(node.id);
          if (nodeBounds && intersects(nodeBounds, rect)) {
            result.push(node);
          }
        });
      }
    }

    return result;
  }

  return {
    queryRect,
    queryNear: (rect, radius) => queryRect(expanded(rect, radius)),
  };
}
