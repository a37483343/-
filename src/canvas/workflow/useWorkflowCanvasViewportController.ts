import { startTransition, useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import {
  ABSOLUTE_MIN_ZOOM,
  boundsForNodes,
  canvasScreenRect,
  normalizeViewport,
  rectFromScreenBounds,
  rectsIntersect,
  sameViewport,
  screenToWorld,
  viewportForRect,
  viewportWorldRect,
  viewportZoomedAroundPoint,
} from '../features/viewport/viewportGeometry';
import { useCanvasViewport, type ApplyViewportDomOptions } from '../hooks/useCanvasViewport';
import { recordCanvasDiagnosticEvent } from '../../utils/canvasPerf';
import type { CanvasNodeData, CanvasPoint, CanvasViewport } from '../../types';
import {
  CANVAS_SAFE_AREA_EDGE_MARGIN,
  CANVAS_SAFE_AREA_MARGIN,
  FREEZE_CULLING_DURING_PAN,
  PAN_CULLING_FREEZE_THRESHOLD_RATIO,
  PAN_CULLING_REFRESH_INTERVAL_MS,
  PAN_CULLING_REFRESH_MIN_SCREEN,
  PAN_CULLING_REFRESH_THRESHOLD_RATIO,
} from './workflowCanvasConstants';

interface ApplyWorkflowViewportOptions extends ApplyViewportDomOptions {
  persist?: boolean;
}

interface UseWorkflowCanvasViewportControllerOptions {
  canvasRef: RefObject<HTMLDivElement | null>;
  worldRef: RefObject<HTMLDivElement | null>;
  gridRef: RefObject<HTMLDivElement | null>;
  viewport: CanvasViewport;
  nodes: CanvasNodeData[];
  currentProjectId?: string;
  setViewport: (viewport: CanvasViewport) => void;
  commitViewport: (viewport: CanvasViewport) => void;
  resetViewport: () => void;
  dragRef: RefObject<unknown | null>;
  panningActiveRef: RefObject<boolean>;
  syncViewportDeps: readonly unknown[];
}

export function useWorkflowCanvasViewportController({
  canvasRef,
  worldRef,
  gridRef,
  viewport,
  nodes,
  currentProjectId,
  setViewport,
  commitViewport,
  resetViewport,
  dragRef,
  panningActiveRef,
  syncViewportDeps,
}: UseWorkflowCanvasViewportControllerOptions) {
  const { applyViewportDom } = useCanvasViewport({ worldRef, gridRef });
  const recoveredViewportProjectRef = useRef<string | undefined>(undefined);
  const panCullingViewportRef = useRef<CanvasViewport | null>(null);
  const panCullingSyncAtRef = useRef(0);
  const [canvasSize, setCanvasSize] = useState(() => ({
    width: typeof window === 'undefined' ? 1280 : window.innerWidth,
    height: typeof window === 'undefined' ? 720 : window.innerHeight,
  }));
  const [liveViewport, setLiveViewport] = useState(viewport);
  const [cullingViewport, setCullingViewport] = useState(viewport);
  const viewportRef = useRef(viewport);
  const cullingViewportRef = useRef(viewport);

  const normalizeCanvasViewport = useCallback((nextViewport: CanvasViewport) => (
    normalizeViewport(nextViewport, ABSOLUTE_MIN_ZOOM)
  ), []);

  const getCanvasSize = useCallback(() => {
    const rect = canvasRef.current?.getBoundingClientRect();
    return {
      width: rect?.width ?? window.innerWidth,
      height: rect?.height ?? window.innerHeight,
    };
  }, [canvasRef]);

  const getCanvasSafeViewport = useCallback(() => {
    const currentCanvasSize = getCanvasSize();
    const fallback = canvasScreenRect(currentCanvasSize);
    const canvasElement = canvasRef.current;
    const canvasRect = canvasElement?.getBoundingClientRect();
    if (!canvasElement || !canvasRect) {
      return fallback;
    }

    let left = CANVAS_SAFE_AREA_EDGE_MARGIN;
    let top = CANVAS_SAFE_AREA_EDGE_MARGIN;
    let right = Math.max(left + 1, currentCanvasSize.width - CANVAS_SAFE_AREA_EDGE_MARGIN);
    let bottom = Math.max(top + 1, currentCanvasSize.height - CANVAS_SAFE_AREA_EDGE_MARGIN);

    const topbarRect = canvasElement.querySelector<HTMLElement>('.canvas-topbar')?.getBoundingClientRect();
    if (topbarRect && topbarRect.bottom > canvasRect.top && topbarRect.top < canvasRect.top + currentCanvasSize.height * 0.4) {
      top = Math.max(top, Math.round(topbarRect.bottom - canvasRect.top + CANVAS_SAFE_AREA_MARGIN));
    }

    const workspaceRailRect = canvasElement.querySelector<HTMLElement>('.canvas-workspace-rail')?.getBoundingClientRect();
    if (
      workspaceRailRect &&
      workspaceRailRect.right > canvasRect.left &&
      workspaceRailRect.right < canvasRect.left + currentCanvasSize.width * 0.35
    ) {
      left = Math.max(left, Math.round(workspaceRailRect.right - canvasRect.left + CANVAS_SAFE_AREA_MARGIN));
    }

    const assistantRect = canvasElement.querySelector<HTMLElement>('.ai-assistant-sidebar:not(.is-collapsed)')?.getBoundingClientRect();
    if (
      assistantRect &&
      assistantRect.left < canvasRect.right &&
      assistantRect.right > canvasRect.left &&
      assistantRect.left > canvasRect.left + currentCanvasSize.width * 0.35
    ) {
      right = Math.min(right, Math.round(assistantRect.left - canvasRect.left - CANVAS_SAFE_AREA_MARGIN));
    }

    const inspectorRect = canvasElement.querySelector<HTMLElement>('.canvas-inspector')?.getBoundingClientRect();
    if (
      inspectorRect &&
      inspectorRect.left < canvasRect.right &&
      inspectorRect.right > canvasRect.left &&
      inspectorRect.left > canvasRect.left + currentCanvasSize.width * 0.15
    ) {
      right = Math.min(right, Math.round(inspectorRect.left - canvasRect.left - CANVAS_SAFE_AREA_MARGIN));
    }

    const bottomSelectors = [
      '.canvas-zoom',
      '.canvas-hint',
      '.canvas-bottom-right-hud',
      '.canvas-log-drawer.is-open',
    ];
    bottomSelectors.forEach((selector) => {
      canvasElement.querySelectorAll<HTMLElement>(selector).forEach((element) => {
        const rect = element.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0 || rect.top < canvasRect.top + currentCanvasSize.height * 0.5) {
          return;
        }
        const elementLeft = rect.left - canvasRect.left;
        const elementRight = rect.right - canvasRect.left;
        if (elementRight <= left || elementLeft >= right) {
          return;
        }
        bottom = Math.min(bottom, Math.round(rect.top - canvasRect.top - CANVAS_SAFE_AREA_MARGIN));
      });
    });

    if (right - left < 1 || bottom - top < 1) {
      return fallback;
    }

    return rectFromScreenBounds(left, top, right, bottom);
  }, [canvasRef, getCanvasSize]);

  const syncCullingViewport = useCallback((nextViewport: CanvasViewport) => {
    cullingViewportRef.current = nextViewport;
    startTransition(() => {
      setCullingViewport((current) => (
        sameViewport(current, nextViewport) ? current : nextViewport
      ));
    });
  }, []);

  const applyViewport = useCallback((
    nextViewport: CanvasViewport,
    options?: ApplyWorkflowViewportOptions,
  ) => {
    const normalizedViewport = normalizeCanvasViewport(nextViewport);
    viewportRef.current = normalizedViewport;
    applyViewportDom(normalizedViewport, { syncGrid: options?.syncGrid, syncRaster: options?.syncRaster });
    if (options?.persist !== false) {
      setLiveViewport(normalizedViewport);
      commitViewport(normalizedViewport);
    }
  }, [applyViewportDom, commitViewport, normalizeCanvasViewport]);

  const commitViewportInteraction = useCallback((nextViewport = viewportRef.current) => {
    applyViewportDom(nextViewport, { syncGrid: true, syncRaster: true });
    startTransition(() => setLiveViewport(nextViewport));
    syncCullingViewport(nextViewport);
    commitViewport(nextViewport);
  }, [applyViewportDom, commitViewport, syncCullingViewport]);

  const beginPanViewportSync = useCallback(() => {
    panCullingViewportRef.current = viewportRef.current;
    panCullingSyncAtRef.current = 0;
    recordCanvasDiagnosticEvent('viewport.panCulling.begin', {
      x: viewportRef.current.x,
      y: viewportRef.current.y,
      zoom: viewportRef.current.zoom,
      freezeMode: FREEZE_CULLING_DURING_PAN,
    });
  }, []);

  const endPanViewportSync = useCallback(() => {
    recordCanvasDiagnosticEvent('viewport.panCulling.end', {
      x: viewportRef.current.x,
      y: viewportRef.current.y,
      zoom: viewportRef.current.zoom,
      freezeMode: FREEZE_CULLING_DURING_PAN,
    });
    panCullingViewportRef.current = null;
    panCullingSyncAtRef.current = 0;
  }, []);

  const maybeSyncPanCullingViewport = useCallback((
    nextViewport: CanvasViewport,
    cullingEnabled: boolean,
    cullingOverscanScreen: number,
  ) => {
    if (!cullingEnabled || !panningActiveRef.current) {
      return;
    }
    const baseline = panCullingViewportRef.current ?? cullingViewportRef.current;
    const threshold = Math.max(
      PAN_CULLING_REFRESH_MIN_SCREEN,
      cullingOverscanScreen * (
        FREEZE_CULLING_DURING_PAN
          ? PAN_CULLING_FREEZE_THRESHOLD_RATIO
          : PAN_CULLING_REFRESH_THRESHOLD_RATIO
      ),
    );
    const deltaX = Math.abs(nextViewport.x - baseline.x);
    const deltaY = Math.abs(nextViewport.y - baseline.y);
    if (
      deltaX < threshold &&
      deltaY < threshold
    ) {
      return;
    }
    const now = typeof performance === 'undefined' ? Date.now() : performance.now();
    if (now - panCullingSyncAtRef.current < PAN_CULLING_REFRESH_INTERVAL_MS) {
      return;
    }
    panCullingSyncAtRef.current = now;
    panCullingViewportRef.current = nextViewport;
    recordCanvasDiagnosticEvent('viewport.panCulling.refresh', {
      deltaX,
      deltaY,
      threshold,
      overscan: cullingOverscanScreen,
      freezeMode: FREEZE_CULLING_DURING_PAN,
    });
    setLiveViewport((current) => (sameViewport(current, nextViewport) ? current : nextViewport));
    syncCullingViewport(nextViewport);
  }, [panningActiveRef, syncCullingViewport]);

  const toWorld = useCallback((clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    return screenToWorld(
      {
        x: clientX - (rect?.left ?? 0),
        y: clientY - (rect?.top ?? 0),
      },
      liveViewport,
    );
  }, [canvasRef, liveViewport]);

  const toCanvasScreen = useCallback((clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    return {
      x: Math.round(clientX - (rect?.left ?? 0)),
      y: Math.round(clientY - (rect?.top ?? 0)),
    };
  }, [canvasRef]);

  const clientToWorld = useCallback((clientX: number, clientY: number, activeViewport = viewportRef.current) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    return screenToWorld(
      {
        x: clientX - (rect?.left ?? 0),
        y: clientY - (rect?.top ?? 0),
      },
      activeViewport,
    );
  }, [canvasRef]);

  const zoomViewportAtScreenPoint = useCallback((
    nextZoom: number,
    screenPoint: CanvasPoint,
    options?: ApplyWorkflowViewportOptions,
  ) => {
    applyViewport(
      viewportZoomedAroundPoint(viewportRef.current, nextZoom, screenPoint, ABSOLUTE_MIN_ZOOM),
      options,
    );
  }, [applyViewport]);

  const zoomViewportFromCenter = useCallback((factor: number) => {
    const safeViewport = getCanvasSafeViewport();
    zoomViewportAtScreenPoint(viewportRef.current.zoom * factor, {
      x: Math.round(safeViewport.centerX),
      y: Math.round(safeViewport.centerY),
    });
  }, [getCanvasSafeViewport, zoomViewportAtScreenPoint]);

  const fitCanvasContent = useCallback(() => {
    const contentBounds = boundsForNodes(nodes);
    if (!contentBounds) {
      resetViewport();
      return;
    }

    applyViewport(viewportForRect(contentBounds, getCanvasSize(), {
      minZoom: ABSOLUTE_MIN_ZOOM,
      safeViewport: getCanvasSafeViewport(),
    }));
  }, [applyViewport, getCanvasSafeViewport, getCanvasSize, nodes, resetViewport]);

  const focusViewportAtWorldPoint = useCallback((
    worldX: number,
    worldY: number,
    options?: { minZoom?: number; zoom?: number },
  ) => {
    const safeViewport = getCanvasSafeViewport();
    const targetZoom = options?.zoom ?? Math.max(liveViewport.zoom, options?.minZoom ?? liveViewport.zoom);
    applyViewport(normalizeViewport({
      ...liveViewport,
      zoom: targetZoom,
      x: Math.round(safeViewport.centerX - worldX * targetZoom),
      y: Math.round(safeViewport.centerY - worldY * targetZoom),
    }, ABSOLUTE_MIN_ZOOM));
  }, [applyViewport, getCanvasSafeViewport, liveViewport]);

  useEffect(() => {
    const updateCanvasSize = () => {
      const rect = canvasRef.current?.getBoundingClientRect();
      const nextSize = {
        width: Math.round(rect?.width ?? window.innerWidth),
        height: Math.round(rect?.height ?? window.innerHeight),
      };
      setCanvasSize((current) => (
        current.width === nextSize.width && current.height === nextSize.height ? current : nextSize
      ));
    };
    updateCanvasSize();
    const observer = typeof ResizeObserver !== 'undefined' && canvasRef.current
      ? new ResizeObserver(updateCanvasSize)
      : undefined;
    if (canvasRef.current && observer) {
      observer.observe(canvasRef.current);
    }
    window.addEventListener('resize', updateCanvasSize);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateCanvasSize);
    };
  }, [canvasRef]);

  useEffect(() => {
    if (!dragRef.current) {
      const normalizedViewport = normalizeCanvasViewport(viewport);
      viewportRef.current = normalizedViewport;
      setLiveViewport((current) => (sameViewport(current, normalizedViewport) ? current : normalizedViewport));
      if (!sameViewport(normalizedViewport, viewport)) {
        setViewport(normalizedViewport);
      }
    }
  }, [canvasSize, dragRef, normalizeCanvasViewport, setViewport, viewport, ...syncViewportDeps]);

  useEffect(() => {
    const recoveryKey = currentProjectId ?? 'default';
    if (recoveredViewportProjectRef.current === recoveryKey || !nodes.length) {
      return;
    }

    const contentBounds = boundsForNodes(nodes);
    if (!contentBounds || canvasSize.width <= 1 || canvasSize.height <= 1) {
      return;
    }

    const activeViewport = normalizeCanvasViewport(viewportRef.current);
    const visibleWorld = viewportWorldRect(activeViewport, canvasSize, Math.max(canvasSize.width, canvasSize.height));
    recoveredViewportProjectRef.current = recoveryKey;

    if (rectsIntersect(visibleWorld, contentBounds)) {
      return;
    }

    applyViewport(viewportForRect(contentBounds, canvasSize, {
      minZoom: ABSOLUTE_MIN_ZOOM,
      safeViewport: getCanvasSafeViewport(),
    }));
  }, [applyViewport, canvasSize, currentProjectId, getCanvasSafeViewport, nodes, normalizeCanvasViewport]);

  useEffect(() => {
    if (!panningActiveRef.current) {
      syncCullingViewport(liveViewport);
    }
  }, [liveViewport, panningActiveRef, syncCullingViewport]);

  return {
    canvasSize,
    liveViewport,
    cullingViewport,
    viewportRef,
    applyViewportDom,
    applyViewport,
    commitViewportInteraction,
    beginPanViewportSync,
    endPanViewportSync,
    normalizeCanvasViewport,
    syncCullingViewport,
    maybeSyncPanCullingViewport,
    toWorld,
    toCanvasScreen,
    clientToWorld,
    zoomViewportAtScreenPoint,
    zoomViewportFromCenter,
    fitCanvasContent,
    focusViewportAtWorldPoint,
  };
}
