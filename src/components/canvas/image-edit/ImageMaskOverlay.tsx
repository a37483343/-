import { useEffect, useRef, useState, type PointerEvent } from 'react';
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

function pointerToCanvasPoint(canvas: HTMLCanvasElement, event: PointerEvent<HTMLCanvasElement>) {
  const rect = canvas.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
  const y = ((event.clientY - rect.top) / rect.height) * canvas.height;
  return { x, y, scale: canvas.width / rect.width };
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
  const [drawing, setDrawing] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    canvas.width = Math.max(1, Math.round(width));
    canvas.height = Math.max(1, Math.round(height));
    const context = canvas.getContext('2d');
    context?.clearRect(0, 0, canvas.width, canvas.height);
    if (!context || !initialDataUrl) {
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
        emitMaskChange();
      })
      .catch(() => {
        if (!cancelled) {
          onMaskChange(undefined, false, {
            width: canvas.width,
            height: canvas.height,
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [height, initialDataUrl, onMaskChange, resetKey, width]);

  function emitMaskChange() {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const hasPaint = canvasHasPaint(canvas);
    onMaskChange(hasPaint ? canvas.toDataURL('image/png') : undefined, hasPaint, {
      width: canvas.width,
      height: canvas.height,
    });
  }

  function drawPoint(event: PointerEvent<HTMLCanvasElement>, start = false) {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const context = canvas.getContext('2d');
    if (!context) {
      return;
    }
    const point = pointerToCanvasPoint(canvas, event);
    configureStroke(context, tool, brushSize, point.scale);
    if (start || !lastPointRef.current) {
      context.beginPath();
      context.arc(point.x, point.y, Math.max(1, (brushSize * point.scale) / 2), 0, Math.PI * 2);
      context.fill();
    } else {
      context.beginPath();
      context.moveTo(lastPointRef.current.x, lastPointRef.current.y);
      context.lineTo(point.x, point.y);
      context.stroke();
    }
    context.globalCompositeOperation = 'source-over';
    lastPointRef.current = { x: point.x, y: point.y };
  }

  function handlePointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (!enabled || !visible) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrawing(true);
    drawPoint(event, true);
    emitMaskChange();
  }

  function handlePointerMove(event: PointerEvent<HTMLCanvasElement>) {
    if (!enabled || !visible || !drawing) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    drawPoint(event);
  }

  function finishDrawing(event: PointerEvent<HTMLCanvasElement>) {
    if (!drawing) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDrawing(false);
    lastPointRef.current = null;
    emitMaskChange();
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
        setDrawing(false);
        lastPointRef.current = null;
        emitMaskChange();
      }}
    />
  );
}
