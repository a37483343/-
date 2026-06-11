import type { CanvasSpatialIndex } from '../canvasSpatialIndex';
import {
  boundsForRects,
  nodeRect,
  translateRect,
  type CanvasRect,
} from '../features/viewport/viewportGeometry';
import type { CanvasSnapGuide } from '../../hooks/useCanvasInteractionLayer';
import type { CanvasNodeData } from '../../types';
import {
  SNAP_GRID_SIZE,
  SNAP_THRESHOLD_SCREEN,
} from './workflowCanvasConstants';

export function boundsForDraggedNodes(
  origins: Array<{ id: string; x: number; y: number; width: number; height: number }>,
) {
  return boundsForRects(
    origins.map((origin) => nodeRect({
      position: { x: origin.x, y: origin.y },
      size: { width: origin.width, height: origin.height },
    })),
  );
}

export function axisSnapMatch(
  movingRect: CanvasRect,
  staticNodes: CanvasNodeData[],
  axis: 'x' | 'y',
  threshold: number,
) {
  const movingPoints = axis === 'x'
    ? [movingRect.left, movingRect.centerX, movingRect.right]
    : [movingRect.top, movingRect.centerY, movingRect.bottom];
  let best:
    | {
        distance: number;
        delta: number;
        coordinate: number;
        staticRect: CanvasRect;
      }
    | undefined;

  staticNodes.forEach((node) => {
    const staticRect = nodeRect(node);
    const staticPoints = axis === 'x'
      ? [staticRect.left, staticRect.centerX, staticRect.right]
      : [staticRect.top, staticRect.centerY, staticRect.bottom];

    movingPoints.forEach((movingPoint) => {
      staticPoints.forEach((staticPoint) => {
        const delta = staticPoint - movingPoint;
        const distance = Math.abs(delta);
        if (distance <= threshold && (!best || distance < best.distance)) {
          best = { distance, delta, coordinate: staticPoint, staticRect };
        }
      });
    });
  });

  return best;
}

export function gridSnapMatch(
  movingRect: CanvasRect,
  axis: 'x' | 'y',
  threshold: number,
  gridSize = SNAP_GRID_SIZE,
) {
  const movingPoints = axis === 'x'
    ? [movingRect.left, movingRect.centerX, movingRect.right]
    : [movingRect.top, movingRect.centerY, movingRect.bottom];
  let best:
    | {
        distance: number;
        delta: number;
        coordinate: number;
      }
    | undefined;

  movingPoints.forEach((movingPoint) => {
    const coordinate = Math.round(movingPoint / gridSize) * gridSize;
    const delta = coordinate - movingPoint;
    const distance = Math.abs(delta);
    if (distance <= threshold && (!best || distance < best.distance)) {
      best = { distance, delta, coordinate };
    }
  });

  return best;
}

export function snapDragToNodes(
  draggedIds: Set<string>,
  originBounds: CanvasRect,
  nodes: CanvasNodeData[],
  dx: number,
  dy: number,
  zoom: number,
  enableNodeSnap: boolean,
  spatialIndex?: Pick<CanvasSpatialIndex, 'queryNear'>,
) {
  const threshold = SNAP_THRESHOLD_SCREEN / zoom;
  const movingRect = translateRect(originBounds, dx, dy);
  const staticNodes = enableNodeSnap
    ? (spatialIndex ? spatialIndex.queryNear(movingRect, threshold + 120) : nodes)
      .filter((node) => !draggedIds.has(node.id))
    : [];
  const xNodeMatch = enableNodeSnap ? axisSnapMatch(movingRect, staticNodes, 'x', threshold) : undefined;
  const yNodeMatch = enableNodeSnap ? axisSnapMatch(movingRect, staticNodes, 'y', threshold) : undefined;
  const xGridMatch = gridSnapMatch(movingRect, 'x', threshold);
  const yGridMatch = gridSnapMatch(movingRect, 'y', threshold);
  const xMatch = xNodeMatch && (!xGridMatch || xNodeMatch.distance <= xGridMatch.distance)
    ? { ...xNodeMatch, kind: 'node' as const }
    : xGridMatch
      ? { ...xGridMatch, kind: 'grid' as const }
      : undefined;
  const yMatch = yNodeMatch && (!yGridMatch || yNodeMatch.distance <= yGridMatch.distance)
    ? { ...yNodeMatch, kind: 'node' as const }
    : yGridMatch
      ? { ...yGridMatch, kind: 'grid' as const }
      : undefined;
  const snappedDx = dx + (xMatch?.delta ?? 0);
  const snappedDy = dy + (yMatch?.delta ?? 0);
  const snappedRect = translateRect(originBounds, snappedDx, snappedDy);
  const guides: CanvasSnapGuide[] = [];

  if (xMatch) {
    guides.push({
      axis: 'vertical',
      x: xMatch.coordinate,
      from: xMatch.kind === 'node' ? Math.min(snappedRect.top, xMatch.staticRect.top) : snappedRect.top - 48,
      to: xMatch.kind === 'node' ? Math.max(snappedRect.bottom, xMatch.staticRect.bottom) : snappedRect.bottom + 48,
    });
  }
  if (yMatch) {
    guides.push({
      axis: 'horizontal',
      y: yMatch.coordinate,
      from: yMatch.kind === 'node' ? Math.min(snappedRect.left, yMatch.staticRect.left) : snappedRect.left - 48,
      to: yMatch.kind === 'node' ? Math.max(snappedRect.right, yMatch.staticRect.right) : snappedRect.right + 48,
    });
  }

  return { dx: snappedDx, dy: snappedDy, guides };
}
