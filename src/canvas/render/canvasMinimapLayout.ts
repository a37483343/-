import type { CSSProperties } from 'react';
import type { CanvasNodeData, CanvasViewport } from '../../types';
import {
  boundsForRects,
  clamp,
  nodeRect,
  type CanvasRect,
} from '../features/viewport/viewportGeometry';

const MINIMAP_MIN_WIDTH = 1000;
const MINIMAP_MIN_HEIGHT = 1300;
const MINIMAP_PADDING_X = 120;
const MINIMAP_PADDING_Y = 300;
const MINIMAP_CENTER_BIAS_X = 45;
const MINIMAP_CENTER_BIAS_Y = -62;

export interface CanvasMinimapBounds extends CanvasRect {
  viewportLeft: number;
  viewportTop: number;
  viewportWidth: number;
  viewportHeight: number;
}

export const EMPTY_MINIMAP_BOUNDS: CanvasMinimapBounds = {
  left: 0,
  top: 0,
  right: 1,
  bottom: 1,
  centerX: 0.5,
  centerY: 0.5,
  width: 1,
  height: 1,
  viewportLeft: 0,
  viewportTop: 0,
  viewportWidth: 1,
  viewportHeight: 1,
};

export function minimapBoundsForCanvas(
  nodes: CanvasNodeData[],
  canvasSize: { width: number; height: number },
): CanvasMinimapBounds {
  const fallbackRect: CanvasRect = {
    left: 0,
    top: 0,
    right: Math.max(1, canvasSize.width),
    bottom: Math.max(1, canvasSize.height),
    centerX: Math.max(1, canvasSize.width) / 2,
    centerY: Math.max(1, canvasSize.height) / 2,
    width: Math.max(1, canvasSize.width),
    height: Math.max(1, canvasSize.height),
  };
  const contentBounds = boundsForRects(nodes.map(nodeRect)) ?? fallbackRect;
  const width = Math.max(MINIMAP_MIN_WIDTH, contentBounds.width + MINIMAP_PADDING_X * 2);
  const height = Math.max(MINIMAP_MIN_HEIGHT, contentBounds.height + MINIMAP_PADDING_Y * 2);
  const centerX = contentBounds.centerX + MINIMAP_CENTER_BIAS_X;
  const centerY = contentBounds.centerY + MINIMAP_CENTER_BIAS_Y;
  const left = centerX - width / 2;
  const top = centerY - height / 2;

  return {
    left,
    top,
    right: left + width,
    bottom: top + height,
    centerX,
    centerY,
    width,
    height,
    viewportLeft: 0,
    viewportTop: 0,
    viewportWidth: 1,
    viewportHeight: 1,
  };
}

export function minimapViewportStyle(
  bounds: CanvasMinimapBounds,
  viewport: CanvasViewport,
  canvasSize: { width: number; height: number },
): CSSProperties {
  const viewportWidth = canvasSize.width / viewport.zoom;
  const viewportHeight = canvasSize.height / viewport.zoom;
  const viewportLeft = -viewport.x / viewport.zoom;
  const viewportTop = -viewport.y / viewport.zoom;
  const left = ((viewportLeft - bounds.left) / bounds.width) * 100;
  const top = ((viewportTop - bounds.top) / bounds.height) * 100;
  const right = left + (viewportWidth / bounds.width) * 100;
  const bottom = top + (viewportHeight / bounds.height) * 100;
  const clippedLeft = clamp(left, 0, 100);
  const clippedTop = clamp(top, 0, 100);
  const clippedRight = clamp(right, 0, 100);
  const clippedBottom = clamp(bottom, 0, 100);

  return {
    left: `${clippedLeft}%`,
    top: `${clippedTop}%`,
    width: `${Math.max(0, clippedRight - clippedLeft)}%`,
    height: `${Math.max(0, clippedBottom - clippedTop)}%`,
  };
}
