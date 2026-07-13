import {
  ChevronLeft,
  ChevronRight,
  Download,
  Maximize2,
  RulerDimensionLine,
  X,
} from 'lucide-react';
import type { CSSProperties, PointerEvent, WheelEvent as ReactWheelEvent } from 'react';
import { useEffect, useRef, useState } from 'react';
import { clamp } from '../../../../canvas/features/viewport/viewportGeometry';
import {
  centerPanOnFittedAxes,
  clampPreviewZoom,
  normalizePreviewWheelDelta,
  previewFitZoomForSize,
  sameCanvasSize,
  scalePanAroundViewportCenter,
} from '../../../../canvas/render/canvasPreviewViewport';
import type { CanvasPoint, CanvasSize } from '../../../../types';
import { CanvasAssetPreview } from './CanvasAssetPreview';

export interface ImagePreviewGalleryItem {
  assetId: string;
  title: string;
}

export interface ImagePreviewSelection extends ImagePreviewGalleryItem {
  items?: ImagePreviewGalleryItem[];
  index?: number;
}

export function ImagePreviewModal({
  image,
  onClose,
  onDownload,
  onNavigate,
}: {
  image: ImagePreviewSelection;
  onClose: () => void;
  onDownload: (assetId: string, title: string) => void;
  onNavigate?: (index: number) => void;
}) {
  const [previewZoom, setPreviewZoom] = useState(1);
  const [previewPan, setPreviewPan] = useState({ x: 0, y: 0 });
  const [previewDragging, setPreviewDragging] = useState(false);
  const [previewImageSize, setPreviewImageSize] = useState<CanvasSize | null>(null);
  const [previewFrameSize, setPreviewFrameSize] = useState<CanvasSize>({ width: 0, height: 0 });
  const previewModalRef = useRef<HTMLDivElement | null>(null);
  const previewFrameRef = useRef<HTMLDivElement | null>(null);
  const previewTransformRef = useRef<{
    zoom: number;
    pan: CanvasPoint;
  }>({
    zoom: 1,
    pan: { x: 0, y: 0 },
  });
  const previewDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const previewNeedsInitialFitRef = useRef(true);
  const previewItems = image.items?.length ? image.items : [{ assetId: image.assetId, title: image.title }];
  const previewIndex = clamp(image.index ?? previewItems.findIndex((item) => item.assetId === image.assetId), 0, previewItems.length - 1);
  const hasPreviewNavigation = previewItems.length > 1;
  function navigatePreviewImage(direction: -1 | 1) {
    if (!hasPreviewNavigation || !onNavigate) {
      return;
    }
    const nextIndex = (previewIndex + direction + previewItems.length) % previewItems.length;
    onNavigate(nextIndex);
  }

  useEffect(() => {
    previewTransformRef.current = {
      zoom: 1,
      pan: { x: 0, y: 0 },
    };
    setPreviewZoom(1);
    setPreviewPan({ x: 0, y: 0 });
    setPreviewDragging(false);
    setPreviewImageSize(null);
    previewDragRef.current = null;
    previewNeedsInitialFitRef.current = true;
  }, [image.assetId]);

  useEffect(() => {
    const frame = previewFrameRef.current;
    if (!frame) {
      return undefined;
    }

    const updateFrameSize = () => {
      setPreviewFrameSize({
        width: frame.clientWidth,
        height: frame.clientHeight,
      });
    };

    updateFrameSize();
    window.addEventListener('resize', updateFrameSize);
    if (typeof ResizeObserver === 'undefined') {
      return () => window.removeEventListener('resize', updateFrameSize);
    }

    const observer = new ResizeObserver(updateFrameSize);
    observer.observe(frame);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateFrameSize);
    };
  }, []);

  const previewFitZoom = previewFitZoomForSize(previewImageSize, previewFrameSize);
  const previewCanPan = Boolean(previewImageSize);
  const previewIsFit = Math.abs(previewZoom - previewFitZoom) <= 0.01;

  useEffect(() => {
    if (!previewNeedsInitialFitRef.current || !previewImageSize || !previewFrameSize.width || !previewFrameSize.height) {
      return;
    }
    previewNeedsInitialFitRef.current = false;
    previewTransformRef.current = {
      zoom: previewFitZoom,
      pan: { x: 0, y: 0 },
    };
    setPreviewZoom(previewFitZoom);
    setPreviewPan({ x: 0, y: 0 });
  }, [previewFitZoom, previewFrameSize.height, previewFrameSize.width, previewImageSize]);

  useEffect(() => {
    const constrainedPan = centerPanOnFittedAxes(
      previewTransformRef.current.pan,
      previewImageSize,
      previewFrameSize,
      previewTransformRef.current.zoom,
    );
    if (constrainedPan.x === previewTransformRef.current.pan.x && constrainedPan.y === previewTransformRef.current.pan.y) {
      return;
    }

    previewTransformRef.current = {
      ...previewTransformRef.current,
      pan: constrainedPan,
    };
    setPreviewPan(constrainedPan);
  }, [previewFrameSize, previewImageSize, previewZoom]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key === 'ArrowLeft' && hasPreviewNavigation) {
        event.preventDefault();
        navigatePreviewImage(-1);
        return;
      }
      if (event.key === 'ArrowRight' && hasPreviewNavigation) {
        event.preventDefault();
        navigatePreviewImage(1);
        return;
      }
      if (event.key === '0' || event.key === '1') {
        event.preventDefault();
        resetPreviewTransform();
        return;
      }
      if (event.key.toLowerCase() === 'f') {
        event.preventDefault();
        fitPreviewToFrame();
        return;
      }
      if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        setPreviewTransform(previewTransformRef.current.zoom * 1.18);
        return;
      }
      if (event.key === '-' || event.key === '_') {
        event.preventDefault();
        setPreviewTransform(previewTransformRef.current.zoom / 1.18);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasPreviewNavigation, onClose, onNavigate, previewFitZoom, previewFrameSize, previewImageSize, previewIndex, previewItems.length, previewZoom]);

  useEffect(() => {
    const modal = previewModalRef.current;
    if (!modal) {
      return undefined;
    }

    function stopModalWheel(event: WheelEvent) {
      event.preventDefault();
      event.stopPropagation();
    }

    modal.addEventListener('wheel', stopModalWheel, { passive: false });
    return () => modal.removeEventListener('wheel', stopModalWheel);
  }, []);

  function setPreviewTransform(
    nextZoom: number,
    options?: {
      center?: boolean;
    },
  ) {
    const clampedZoom = clampPreviewZoom(nextZoom);
    const currentTransform = previewTransformRef.current;
    const nextPan = options?.center
      ? { x: 0, y: 0 }
      : scalePanAroundViewportCenter(
          currentTransform.pan,
          currentTransform.zoom,
          clampedZoom,
          previewImageSize,
          previewFrameSize,
        );
    previewTransformRef.current = {
      zoom: clampedZoom,
      pan: nextPan,
    };
    setPreviewZoom(clampedZoom);
    setPreviewPan(nextPan);
  }

  function fitPreviewToFrame() {
    setPreviewTransform(previewFitZoom, { center: true });
  }

  function resetPreviewTransform() {
    setPreviewTransform(1, { center: true });
  }

  function togglePreviewFit() {
    if (previewIsFit && previewFitZoom !== 1) {
      resetPreviewTransform();
      return;
    }
    fitPreviewToFrame();
  }

  function applyPreviewWheelZoom(event: {
    deltaMode: number;
    deltaY: number;
    preventDefault: () => void;
    stopPropagation: () => void;
  }) {
    event.preventDefault();
    event.stopPropagation();
    const { zoom: currentZoom } = previewTransformRef.current;
    setPreviewTransform(currentZoom * Math.exp(-normalizePreviewWheelDelta(event) * 0.0018));
  }

  useEffect(() => {
    const frame = previewFrameRef.current;
    if (!frame) {
      return undefined;
    }

    function handleNativePreviewWheel(event: WheelEvent) {
      applyPreviewWheelZoom(event);
      event.stopImmediatePropagation();
    }

    frame.addEventListener('wheel', handleNativePreviewWheel, { passive: false });
    return () => frame.removeEventListener('wheel', handleNativePreviewWheel);
  });

  function zoomPreview(event: ReactWheelEvent<HTMLDivElement>) {
    applyPreviewWheelZoom(event);
  }

  function startPreviewPan(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !previewCanPan) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    previewDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: previewTransformRef.current.pan.x,
      originY: previewTransformRef.current.pan.y,
    };
    setPreviewDragging(true);
  }

  function movePreviewPan(event: PointerEvent<HTMLDivElement>) {
    const drag = previewDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }

    if ((event.buttons & 1) !== 1) {
      stopPreviewPan(event);
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    const nextPan = {
      x: drag.originX + event.clientX - drag.startX,
      y: drag.originY + event.clientY - drag.startY,
    };
    const constrainedPan = centerPanOnFittedAxes(
      nextPan,
      previewImageSize,
      previewFrameSize,
      previewTransformRef.current.zoom,
    );
    previewTransformRef.current = {
      ...previewTransformRef.current,
      pan: constrainedPan,
    };
    setPreviewPan(constrainedPan);
  }

  function stopPreviewPan(event: PointerEvent<HTMLDivElement>) {
    const drag = previewDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    previewDragRef.current = null;
    setPreviewDragging(false);
  }

  const previewDisplaySize = previewImageSize
    ? {
        width: previewImageSize.width * previewZoom,
        height: previewImageSize.height * previewZoom,
      }
    : undefined;
  const previewImageLayerStyle = previewDisplaySize
    ? ({
        width: `${previewDisplaySize.width}px`,
        height: `${previewDisplaySize.height}px`,
        ...(previewFrameSize.width && previewFrameSize.height
          ? {
              left: `${previewFrameSize.width / 2 + previewPan.x - previewDisplaySize.width / 2}px`,
              top: `${previewFrameSize.height / 2 + previewPan.y - previewDisplaySize.height / 2}px`,
              transform: 'none',
            }
          : {}),
      } as CSSProperties)
    : undefined;
  const originalImageStyle = previewDisplaySize
    ? ({
        display: 'block',
        width: '100%',
        height: '100%',
        maxWidth: 'none',
        maxHeight: 'none',
        minHeight: 0,
      } as CSSProperties)
    : undefined;

  return (
    <div
      ref={previewModalRef}
      className="image-preview-modal"
      role="dialog"
      aria-modal="true"
      aria-label="图片预览"
      onPointerDown={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="image-preview-modal__panel" onPointerDown={(event) => event.stopPropagation()}>
        <div className="image-preview-modal__actions">
          <span className="image-preview-modal__zoom-status">{Math.round(previewZoom * 100)}%</span>
          {hasPreviewNavigation ? (
            <span className="image-preview-modal__gallery-status">{previewIndex + 1}/{previewItems.length}</span>
          ) : null}
          <button type="button" title="适应窗口" onClick={fitPreviewToFrame}>
            <Maximize2 size={15} />
            适应
          </button>
          <button type="button" title="按原图大小显示" onClick={resetPreviewTransform}>
            <RulerDimensionLine size={15} />
            原图
          </button>
          <button type="button" title="下载图片" onClick={() => onDownload(image.assetId, image.title)}>
            <Download size={15} />
            下载
          </button>
          <button type="button" title="关闭预览" onClick={onClose}>
            <X size={15} />
            关闭
          </button>
        </div>
        <div
          ref={previewFrameRef}
          className={`image-preview-modal__image ${previewCanPan ? 'is-zoomed' : ''} ${
            previewDragging ? 'is-panning' : ''
          }`}
          onWheel={zoomPreview}
          onPointerDown={startPreviewPan}
          onPointerMove={movePreviewPan}
          onPointerUp={stopPreviewPan}
          onPointerCancel={stopPreviewPan}
          onLostPointerCapture={stopPreviewPan}
          onDoubleClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            togglePreviewFit();
          }}
        >
          {hasPreviewNavigation ? (
            <>
              <button
                className="image-preview-modal__nav image-preview-modal__nav--prev"
                type="button"
                title="Previous image"
                aria-label="Previous image"
                onPointerDown={(event) => event.stopPropagation()}
                onDoubleClick={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  navigatePreviewImage(-1);
                }}
              >
                <ChevronLeft size={28} />
              </button>
              <button
                className="image-preview-modal__nav image-preview-modal__nav--next"
                type="button"
                title="Next image"
                aria-label="Next image"
                onPointerDown={(event) => event.stopPropagation()}
                onDoubleClick={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  navigatePreviewImage(1);
                }}
              >
                <ChevronRight size={28} />
              </button>
            </>
          ) : null}
          <div className="image-preview-modal__image-layer" style={previewImageLayerStyle}>
            <CanvasAssetPreview
              assetId={image.assetId}
              alt={image.title}
              renderMode="full"
              imageStyle={originalImageStyle}
              onAssetReady={(asset) => {
                if (asset.width && asset.height) {
                  const nextImageSize = { width: asset.width, height: asset.height };
                  setPreviewImageSize((currentImageSize) => (
                    currentImageSize && sameCanvasSize(currentImageSize, nextImageSize)
                      ? currentImageSize
                      : nextImageSize
                  ));
                }
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
