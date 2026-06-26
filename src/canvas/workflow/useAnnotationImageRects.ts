import { useCallback, useEffect, useRef, useState } from 'react';
import type { AnnotationRect } from '../annotations/annotationGeometry';
import type { CanvasNodeData, CanvasPoint } from '../../types';

function sameAnnotationRect(left?: AnnotationRect, right?: AnnotationRect) {
  if (!left || !right) {
    return left === right;
  }
  return left.x === right.x &&
    left.y === right.y &&
    left.width === right.width &&
    left.height === right.height;
}

export function useAnnotationImageRects(nodes: CanvasNodeData[]) {
  const imageRectNodePositionRef = useRef<Map<string, CanvasPoint>>(new Map());
  const [imageRects, setImageRects] = useState<Record<string, AnnotationRect>>({});

  const rememberImageRect = useCallback((nodeId: string, imageRect: AnnotationRect, nodePosition?: CanvasPoint) => {
    if (nodePosition) {
      imageRectNodePositionRef.current.set(nodeId, { ...nodePosition });
    }
    setImageRects((current) => (
      sameAnnotationRect(current[nodeId], imageRect)
        ? current
        : { ...current, [nodeId]: imageRect }
    ));
  }, []);

  useEffect(() => {
    const nodeById = new Map(nodes.map((node) => [node.id, node]));
    setImageRects((current) => {
      let next = current;
      Object.entries(current).forEach(([nodeId, imageRect]) => {
        const node = nodeById.get(nodeId);
        const anchoredPosition = imageRectNodePositionRef.current.get(nodeId);
        if (!node || !anchoredPosition) {
          return;
        }
        const dx = node.position.x - anchoredPosition.x;
        const dy = node.position.y - anchoredPosition.y;
        if (!dx && !dy) {
          return;
        }
        if (next === current) {
          next = { ...current };
        }
        next[nodeId] = {
          ...imageRect,
          x: imageRect.x + dx,
          y: imageRect.y + dy,
        };
        imageRectNodePositionRef.current.set(nodeId, { ...node.position });
      });
      return next;
    });
  }, [nodes]);

  return { imageRects, rememberImageRect };
}
