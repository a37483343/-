import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import type { CanvasPoint } from '../../types';
import { readStorage, writeStorage } from '../../utils/storage';
import { useFloatingPanelDrag } from '../canvas/floating/useFloatingPanelDrag';

const KNOWLEDGE_PANEL_POSITION_KEY = 'dark-ai-knowledge-panel-screen-position-v1';
const KNOWLEDGE_PANEL_COMPACT_BREAKPOINT = 1080;
const KNOWLEDGE_PANEL_EDGE_MARGIN = 16;
const KNOWLEDGE_PANEL_DESKTOP_WIDTH = 860;
const KNOWLEDGE_PANEL_DESKTOP_RESERVED_WIDTH = 300;
const KNOWLEDGE_PANEL_DESKTOP_HEIGHT = 760;
const KNOWLEDGE_PANEL_DESKTOP_VERTICAL_GAP = 72;
const KNOWLEDGE_PANEL_COMPACT_VERTICAL_GAP = 40;

interface UseKnowledgePanelPositionOptions {
  projectId?: string;
  initialPosition: CanvasPoint;
}

function knowledgePanelPositionKey(projectId?: string) {
  return projectId ? `${KNOWLEDGE_PANEL_POSITION_KEY}:${projectId}` : KNOWLEDGE_PANEL_POSITION_KEY;
}

function isCanvasPoint(value: unknown): value is CanvasPoint {
  return Boolean(
    value &&
      typeof value === 'object' &&
      typeof (value as CanvasPoint).x === 'number' &&
      typeof (value as CanvasPoint).y === 'number' &&
      Number.isFinite((value as CanvasPoint).x) &&
      Number.isFinite((value as CanvasPoint).y),
  );
}

function currentViewportSize() {
  if (typeof window === 'undefined') {
    return { width: 1440, height: 900 };
  }
  return {
    width: window.innerWidth,
    height: window.innerHeight,
  };
}

function clampNumber(value: number, min: number, max: number) {
  if (max < min) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}

function knowledgePanelMetrics(viewport = currentViewportSize()) {
  const compact = viewport.width <= KNOWLEDGE_PANEL_COMPACT_BREAKPOINT;
  const width = compact
    ? Math.max(320, viewport.width - KNOWLEDGE_PANEL_EDGE_MARGIN * 2)
    : Math.min(
        KNOWLEDGE_PANEL_DESKTOP_WIDTH,
        Math.max(320, viewport.width - KNOWLEDGE_PANEL_DESKTOP_RESERVED_WIDTH),
      );
  const height = compact
    ? Math.min(780, Math.max(320, viewport.height - KNOWLEDGE_PANEL_COMPACT_VERTICAL_GAP))
    : Math.min(
        KNOWLEDGE_PANEL_DESKTOP_HEIGHT,
        Math.max(320, viewport.height - KNOWLEDGE_PANEL_DESKTOP_VERTICAL_GAP),
      );
  return { compact, width, height };
}

function clampKnowledgePanelPosition(position: CanvasPoint, viewport = currentViewportSize()): CanvasPoint {
  const metrics = knowledgePanelMetrics(viewport);
  const maxX = viewport.width - KNOWLEDGE_PANEL_EDGE_MARGIN - metrics.width;
  const maxY = viewport.height - KNOWLEDGE_PANEL_EDGE_MARGIN - metrics.height;
  return {
    x: metrics.compact
      ? KNOWLEDGE_PANEL_EDGE_MARGIN
      : clampNumber(position.x, KNOWLEDGE_PANEL_EDGE_MARGIN, maxX),
    y: clampNumber(position.y, KNOWLEDGE_PANEL_EDGE_MARGIN, maxY),
  };
}

function readPanelPosition(projectId: string | undefined, fallback: CanvasPoint) {
  const saved = readStorage<unknown>(knowledgePanelPositionKey(projectId), undefined);
  return clampKnowledgePanelPosition(isCanvasPoint(saved) ? saved : fallback);
}

export function useKnowledgePanelPosition({
  projectId,
  initialPosition,
}: UseKnowledgePanelPositionOptions) {
  const [panelPosition, setPanelPosition] = useState(() => readPanelPosition(projectId, initialPosition));
  const [viewportSize, setViewportSize] = useState(currentViewportSize);
  const panelElementRef = useRef<HTMLDivElement | null>(null);
  const panelPositionRef = useRef(panelPosition);
  const viewportSizeRef = useRef(viewportSize);
  const panelPositionKeyRef = useRef(knowledgePanelPositionKey(projectId));
  const skipNextPositionPersistRef = useRef(false);

  useEffect(() => {
    const nextKey = knowledgePanelPositionKey(projectId);
    if (panelPositionKeyRef.current === nextKey) {
      return;
    }
    panelPositionKeyRef.current = nextKey;
    skipNextPositionPersistRef.current = true;
    setPanelPosition(readPanelPosition(projectId, initialPosition));
  }, [initialPosition, projectId]);

  useEffect(() => {
    panelPositionRef.current = panelPosition;
    if (skipNextPositionPersistRef.current) {
      skipNextPositionPersistRef.current = false;
      return;
    }
    writeStorage(panelPositionKeyRef.current, panelPosition);
  }, [panelPosition]);

  useEffect(() => {
    viewportSizeRef.current = viewportSize;
  }, [viewportSize]);

  useEffect(() => {
    function clampPanelToViewport() {
      const nextViewport = currentViewportSize();
      setViewportSize(nextViewport);
      setPanelPosition((current) => clampKnowledgePanelPosition(current, nextViewport));
    }

    clampPanelToViewport();
    window.addEventListener('resize', clampPanelToViewport);
    return () => window.removeEventListener('resize', clampPanelToViewport);
  }, []);

  const commitPanelPosition = useCallback((position: CanvasPoint) => {
    const compact = knowledgePanelMetrics(viewportSizeRef.current).compact;
    const element = panelElementRef.current;
    if (element) {
      element.style.left = compact ? `${KNOWLEDGE_PANEL_EDGE_MARGIN}px` : `${position.x}px`;
      element.style.top = `${position.y}px`;
      element.style.right = compact ? `${KNOWLEDGE_PANEL_EDGE_MARGIN}px` : 'auto';
    }
    setPanelPosition((current) => (
      current.x === position.x && current.y === position.y
        ? current
        : position
    ));
  }, []);

  const {
    isDragging: isDraggingPanel,
    startDrag: startPanelDrag,
    moveDrag: movePanel,
    stopDrag: stopPanelDrag,
  } = useFloatingPanelDrag({
    panelRef: panelElementRef,
    positionRef: panelPositionRef,
    viewportRef: viewportSizeRef,
    clampPosition: clampKnowledgePanelPosition,
    commitPosition: commitPanelPosition,
  });

  const compactPanelLayout = knowledgePanelMetrics(viewportSize).compact;
  const panelStyle: CSSProperties = compactPanelLayout
    ? { left: KNOWLEDGE_PANEL_EDGE_MARGIN, top: panelPosition.y, right: KNOWLEDGE_PANEL_EDGE_MARGIN }
    : { left: panelPosition.x, top: panelPosition.y, right: 'auto' };

  return {
    panelElementRef,
    panelStyle,
    isDraggingPanel,
    startPanelDrag,
    movePanel,
    stopPanelDrag,
  };
}
