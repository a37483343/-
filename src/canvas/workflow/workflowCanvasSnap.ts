import type { CanvasSpatialIndex } from '../canvasSpatialIndex';
import {
  boundsForRects,
  nodeRect,
  translateRect,
  type CanvasRect,
} from '../features/viewport/viewportGeometry';
import type {
  CanvasSnapAlignment,
  CanvasSnapFeedback,
  CanvasSnapGuide,
} from '../../hooks/useCanvasInteractionLayer';
import type { CanvasNodeData } from '../../types';
import {
  GRID_SNAP_THRESHOLD_SCREEN,
  NODE_SNAP_PRIORITY_BIAS_SCREEN,
  SNAP_GRID_SIZE,
  SNAP_THRESHOLD_SCREEN,
} from './workflowCanvasConstants';

const SNAP_ALIGNMENTS: CanvasSnapAlignment[] = ['start', 'center', 'end'];

function snapAlignmentLabel(axis: 'x' | 'y', alignment: CanvasSnapAlignment) {
  if (axis === 'x') {
    return alignment === 'start' ? '左侧对齐' : alignment === 'center' ? '水平居中' : '右侧对齐';
  }
  return alignment === 'start' ? '顶部对齐' : alignment === 'center' ? '垂直居中' : '底部对齐';
}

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
        alignment: CanvasSnapAlignment;
      }
    | undefined;

  staticNodes.forEach((node) => {
    const staticRect = nodeRect(node);
    const staticPoints = axis === 'x'
      ? [staticRect.left, staticRect.centerX, staticRect.right]
      : [staticRect.top, staticRect.centerY, staticRect.bottom];

    movingPoints.forEach((movingPoint, movingIndex) => {
      staticPoints.forEach((staticPoint) => {
        const delta = staticPoint - movingPoint;
        const distance = Math.abs(delta);
        if (distance <= threshold && (!best || distance < best.distance)) {
          best = {
            distance,
            delta,
            coordinate: staticPoint,
            staticRect,
            alignment: SNAP_ALIGNMENTS[movingIndex],
          };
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
        alignment: CanvasSnapAlignment;
      }
    | undefined;

  movingPoints.forEach((movingPoint, movingIndex) => {
    const coordinate = Math.round(movingPoint / gridSize) * gridSize;
    const delta = coordinate - movingPoint;
    const distance = Math.abs(delta);
    if (distance <= threshold && (!best || distance < best.distance)) {
      best = { distance, delta, coordinate, alignment: SNAP_ALIGNMENTS[movingIndex] };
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
  const gridThreshold = GRID_SNAP_THRESHOLD_SCREEN / zoom;
  const nodePriorityBias = NODE_SNAP_PRIORITY_BIAS_SCREEN / zoom;
  const movingRect = translateRect(originBounds, dx, dy);
  const staticNodes = enableNodeSnap
    ? (spatialIndex ? spatialIndex.queryNear(movingRect, threshold + 120) : nodes)
      .filter((node) => !draggedIds.has(node.id))
    : [];
  const xNodeMatch = enableNodeSnap ? axisSnapMatch(movingRect, staticNodes, 'x', threshold) : undefined;
  const yNodeMatch = enableNodeSnap ? axisSnapMatch(movingRect, staticNodes, 'y', threshold) : undefined;
  const xGridMatch = gridSnapMatch(movingRect, 'x', gridThreshold);
  const yGridMatch = gridSnapMatch(movingRect, 'y', gridThreshold);
  const xMatch = xNodeMatch && (!xGridMatch || xNodeMatch.distance <= xGridMatch.distance + nodePriorityBias)
    ? { ...xNodeMatch, kind: 'node' as const }
    : xGridMatch
      ? { ...xGridMatch, kind: 'grid' as const }
      : undefined;
  const yMatch = yNodeMatch && (!yGridMatch || yNodeMatch.distance <= yGridMatch.distance + nodePriorityBias)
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
      kind: xMatch.kind,
      alignment: xMatch.alignment,
      from: xMatch.kind === 'node' ? Math.min(snappedRect.top, xMatch.staticRect.top) : snappedRect.top - 48,
      to: xMatch.kind === 'node' ? Math.max(snappedRect.bottom, xMatch.staticRect.bottom) : snappedRect.bottom + 48,
    });
  }
  if (yMatch) {
    guides.push({
      axis: 'horizontal',
      y: yMatch.coordinate,
      kind: yMatch.kind,
      alignment: yMatch.alignment,
      from: yMatch.kind === 'node' ? Math.min(snappedRect.left, yMatch.staticRect.left) : snappedRect.left - 48,
      to: yMatch.kind === 'node' ? Math.max(snappedRect.right, yMatch.staticRect.right) : snappedRect.right + 48,
    });
  }

  let feedback: CanvasSnapFeedback | undefined;
  if (xMatch || yMatch) {
    const matches = [xMatch, yMatch].filter(Boolean) as Array<NonNullable<typeof xMatch | typeof yMatch>>;
    const hasNodeMatch = matches.some((match) => match.kind === 'node');
    const hasGridMatch = matches.some((match) => match.kind === 'grid');
    const kind = hasNodeMatch && hasGridMatch ? 'mixed' : hasNodeMatch ? 'node' : 'grid';
    const prefix = kind === 'mixed' ? '节点 + 网格吸附' : hasNodeMatch ? '节点吸附' : '网格吸附';
    const detail = xMatch && yMatch
      ? '双轴对齐'
      : xMatch
        ? snapAlignmentLabel('x', xMatch.alignment)
        : snapAlignmentLabel('y', yMatch!.alignment);
    feedback = {
      x: snappedRect.centerX,
      y: snappedRect.top - 34 / zoom,
      scale: 1 / zoom,
      kind,
      label: `${prefix} · ${detail}`,
    };
  }

  return { dx: snappedDx, dy: snappedDy, guides, feedback };
}
