import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { canvasHasPaint } from '../../../canvas/imageEditing/maskCanvas';

export type ImageMaskTool = 'brush' | 'eraser';

interface ImageMaskOverlayProps {
  enabled: boolean;
  visible: boolean;
  width: number;
  height: number;
  tool: ImageMaskTool;
  brushSize: number;
  resetKey: number;
  initialDataUrl?: string;
  onMaskChange: (
    dataUrl: string | undefined,
    hasPaint: boolean,
    size: { width: number; height: number },
  ) => void;
}

function loadMaskImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('蒙版图像无法载入。'));
    image.src = dataUrl;
  });
}

interface MaskPoint {
  x: number;
  y: number;
  scale: number;
  start?: boolean;
}

function pointerToCanvasPoint(
  canvas: HTMLCanvasElement,
  event: Pick<PointerEvent, 'clientX' | 'clientY'>,
) {
  const rect = canvas.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
  const y = ((event.clientY - rect.top) / rect.height) * canvas.height;
  return { x, y, scale: canvas.width / rect.width };
}

function pointsFromPointerEvent(
  canvas: HTMLCanvasElement,
  event: ReactPointerEvent<HTMLCanvasElement>,
  start = false,
): MaskPoint[] {
  const nativeEvent = event.nativeEvent;
  const coalescedEvents = typeof nativeEvent.getCoalescedEvents === 'function'
    ? nativeEvent.getCoalescedEvents()
    : [nativeEvent];

  return coalescedEvents.map((pointerEvent, index) => ({
    ...pointerToCanvasPoint(canvas, pointerEvent),
    start: start && index === 0,
  }));
}

function configureStroke(
  context: CanvasRenderingContext2D,
  tool: ImageMaskTool,
  brushSize: number,
  scale: number,
) {
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.lineWidth = Math.max(2, brushSize * scale);
  context.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';
  context.strokeStyle = 'rgba(76, 143, 255, 0.58)';
  context.fillStyle = 'rgba(76, 143, 255, 0.58)';
}

export function ImageMaskOverlay({
  enabled,
  visible,
  width,
  height,
  tool,
  brushSize,
  resetKey,
  initialDataUrl,
  onMaskChange,
}: ImageMaskOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const drawingRef = useRef(false);
  const activePointerIdRef = useRef<number | undefined>(undefined);
  const pendingPointsRef = useRef<MaskPoint[]>([]);
  const drawFrameRef = useRef<number | undefined>(undefined);
  const commitTimerRef = useRef<number | undefined>(undefined);
  const maskDirtyRef = useRef(false);
  const paintLikelyHasPaintRef = useRef(Boolean(initialDataUrl));
  const needsPaintScanRef = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    cancelScheduledWork();
    drawingRef.current = false;
    activePointerIdRef.current = undefined;
    lastPointRef.current = null;
    pendingPointsRef.current = [];
    maskDirtyRef.current = false;
    needsPaintScanRef.current = false;
    canvas.width = Math.max(1, Math.round(width));
    canvas.height = Math.max(1, Math.round(height));
    const context = canvas.getContext('2d');
    context?.clearRect(0, 0, canvas.width, canvas.height);
    if (!context || !initialDataUrl) {
      paintLikelyHasPaintRef.current = false;
      onMaskChange(undefined, false, {
        width: canvas.width,
        height: canvas.height,
      });
      return;
    }

    let cancelled = false;
    void loadMaskImage(initialDataUrl)
      .then((image) => {
        if (cancelled) {
          return;
        }
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        paintLikelyHasPaintRef.current = true;
        emitMaskChange();
      })
      .catch(() => {
        if (!cancelled) {
          paintLikelyHasPaintRef.current = false;
          onMaskChange(undefined, false, {
            width: canvas.width,
            height: canvas.height,
          });
        }
      });
    return () => {
      cancelled = true;
      cancelScheduledWork();
    };
  }, [height, initialDataUrl, onMaskChange, resetKey, width]);

  useEffect(() => () => {
    cancelScheduledWork();
  }, []);

  function cancelScheduledWork() {
    if (drawFrameRef.current !== undefined) {
      window.cancelAnimationFrame(drawFrameRef.current);
      drawFrameRef.current = undefined;
    }
    if (commitTimerRef.current !== undefined) {
      window.clearTimeout(commitTimerRef.current);
      commitTimerRef.current = undefined;
    }
  }

  function emitMaskChange() {
    flushPendingPoints();
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const hasPaint = needsPaintScanRef.current ? canvasHasPaint(canvas) : paintLikelyHasPaintRef.current;
    paintLikelyHasPaintRef.current = hasPaint;
    needsPaintScanRef.current = false;
    maskDirtyRef.current = false;
    onMaskChange(hasPaint ? canvas.toDataURL('image/png') : undefined, hasPaint, {
      width: canvas.width,
      height: canvas.height,
    });
  }

  function queueMaskCommit() {
    if (!maskDirtyRef.current) {
      return;
    }
    if (commitTimerRef.current !== undefined) {
      window.clearTimeout(commitTimerRef.current);
    }
    commitTimerRef.current = window.setTimeout(() => {
      commitTimerRef.current = undefined;
      emitMaskChange();
    }, 0);
  }

  function requestDrawFlush() {
    if (drawFrameRef.current !== undefined) {
      return;
    }
    drawFrameRef.current = window.requestAnimationFrame(flushPendingPoints);
  }

  function queueDrawPoints(event: ReactPointerEvent<HTMLCanvasElement>, start = false) {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    pendingPointsRef.current.push(...pointsFromPointerEvent(canvas, event, start));
    requestDrawFlush();
  }

  function flushPendingPoints() {
    if (drawFrameRef.current !== undefined) {
      window.cancelAnimationFrame(drawFrameRef.current);
      drawFrameRef.current = undefined;
    }
    const canvas = canvasRef.current;
    if (!canvas || !pendingPointsRef.current.length) {
      return;
    }
    const context = canvas.getContext('2d');
    if (!context) {
      pendingPointsRef.current = [];
      return;
    }
    const points = pendingPointsRef.current.splice(0);
    for (const point of points) {
      configureStroke(context, tool, brushSize, point.scale);
      if (point.start || !lastPointRef.current) {
        context.beginPath();
        context.arc(point.x, point.y, Math.max(1, (brushSize * point.scale) / 2), 0, Math.PI * 2);
        context.fill();
      } else {
        context.beginPath();
        context.moveTo(lastPointRef.current.x, lastPointRef.current.y);
        context.lineTo(point.x, point.y);
        context.stroke();
      }
      lastPointRef.current = { x: point.x, y: point.y };
    }
    context.globalCompositeOperation = 'source-over';
    maskDirtyRef.current = true;
    if (tool === 'eraser') {
      needsPaintScanRef.current = true;
    } else {
      paintLikelyHasPaintRef.current = true;
    }
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (!enabled || !visible) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (commitTimerRef.current !== undefined) {
      window.clearTimeout(commitTimerRef.current);
      commitTimerRef.current = undefined;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    drawingRef.current = true;
    activePointerIdRef.current = event.pointerId;
    queueDrawPoints(event, true);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (!enabled || !visible || !drawingRef.current || activePointerIdRef.current !== event.pointerId) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    queueDrawPoints(event);
  }

  function finishDrawing(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current || activePointerIdRef.current !== event.pointerId) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    queueDrawPoints(event);
    flushPendingPoints();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    drawingRef.current = false;
    activePointerIdRef.current = undefined;
    lastPointRef.current = null;
    queueMaskCommit();
  }

  return (
    <canvas
      ref={canvasRef}
      className={`image-mask-overlay ${enabled ? 'is-enabled' : ''} ${visible ? '' : 'is-hidden'} ${tool === 'eraser' ? 'is-eraser' : ''}`.trim()}
      aria-hidden={!enabled}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrawing}
      onPointerCancel={finishDrawing}
      onLostPointerCapture={() => {
        if (drawingRef.current) {
          flushPendingPoints();
          queueMaskCommit();
        }
        drawingRef.current = false;
        activePointerIdRef.current = undefined;
        lastPointRef.current = null;
      }}
    />
  );
}
