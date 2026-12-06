import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { Download, X } from 'lucide-react';
import { imageModelDisplayLabel } from '../canvas/nodes/shared/providerModelOptions';
import type { ImageResult } from './studioTypes';

interface StudioImageDetailPoint {
  x: number;
  y: number;
}

interface StudioImageDetailSize {
  width: number;
  height: number;
}

const STUDIO_IMAGE_DETAIL_MIN_ZOOM = 0.04;
const STUDIO_IMAGE_DETAIL_MAX_ZOOM = 6;
const STUDIO_IMAGE_DETAIL_WHEEL_INTENSITY = 0.0018;
const STUDIO_IMAGE_DETAIL_MAX_WHEEL_DELTA = 120;

function clampNumber(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function clampStudioImageDetailZoom(zoom: number) {
  if (!Number.isFinite(zoom)) {
    return 1;
  }
  return Number(clampNumber(zoom, STUDIO_IMAGE_DETAIL_MIN_ZOOM, STUDIO_IMAGE_DETAIL_MAX_ZOOM).toFixed(4));
}

function studioImageDetailNaturalSize(result: Pick<ImageResult, 'width' | 'height'>): StudioImageDetailSize | null {
  const width = Number(result.width);
  const height = Number(result.height);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }
  return { width, height };
}

function studioImageDetailFitZoom(
  imageSize: StudioImageDetailSize | null,
  frameSize: StudioImageDetailSize,
) {
  if (!imageSize || frameSize.width <= 0 || frameSize.height <= 0) {
    return 1;
  }
  return clampStudioImageDetailZoom(Math.min(
    1,
    frameSize.width / imageSize.width,
    frameSize.height / imageSize.height,
  ));
}

function constrainStudioImageDetailPan(
  pan: StudioImageDetailPoint,
  imageSize: StudioImageDetailSize | null,
  frameSize: StudioImageDetailSize,
  zoom: number,
) {
  if (!imageSize || frameSize.width <= 0 || frameSize.height <= 0) {
    return { x: 0, y: 0 };
  }
  const displayWidth = imageSize.width * zoom;
  const displayHeight = imageSize.height * zoom;
  const overflowX = Math.max(0, (displayWidth - frameSize.width) / 2);
  const overflowY = Math.max(0, (displayHeight - frameSize.height) / 2);
  return {
    x: overflowX ? clampNumber(pan.x, -overflowX, overflowX) : 0,
    y: overflowY ? clampNumber(pan.y, -overflowY, overflowY) : 0,
  };
}

function scaleStudioImagePanAroundCenter(
  pan: StudioImageDetailPoint,
  currentZoom: number,
  nextZoom: number,
) {
  const ratio = currentZoom > 0 ? nextZoom / currentZoom : 1;
  return {
    x: pan.x * ratio,
    y: pan.y * ratio,
  };
}

function scaleStudioImagePanAroundAnchor(
  anchor: StudioImageDetailPoint,
  pan: StudioImageDetailPoint,
  imageSize: StudioImageDetailSize,
  frameSize: StudioImageDetailSize,
  currentZoom: number,
  nextZoom: number,
) {
  const currentDisplayWidth = imageSize.width * currentZoom;
  const currentDisplayHeight = imageSize.height * currentZoom;
  const currentLeft = frameSize.width / 2 + pan.x - currentDisplayWidth / 2;
  const currentTop = frameSize.height / 2 + pan.y - currentDisplayHeight / 2;
  const imageLocalX = (anchor.x - currentLeft) / currentZoom;
  const imageLocalY = (anchor.y - currentTop) / currentZoom;
  const nextDisplayWidth = imageSize.width * nextZoom;
  const nextDisplayHeight = imageSize.height * nextZoom;
  return {
    x: anchor.x - imageLocalX * nextZoom - frameSize.width / 2 + nextDisplayWidth / 2,
    y: anchor.y - imageLocalY * nextZoom - frameSize.height / 2 + nextDisplayHeight / 2,
  };
}

function formatResultTime(value?: string) {
  if (!value) return '刚刚';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDurationMs(value?: number) {
  if (!Number.isFinite(value) || !value || value < 0) {
    return '未记录';
  }
  const totalSeconds = Math.max(1, Math.round(value / 1000));
  if (totalSeconds < 60) {
    return `${totalSeconds} 秒`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return seconds ? `${minutes} 分 ${seconds} 秒` : `${minutes} 分钟`;
}

interface StudioImageDetailModalProps {
  result: ImageResult;
  onClose: () => void;
  onDownload: (result: ImageResult) => void | Promise<void>;
}

export function StudioImageDetailModal({
  result,
  onClose,
  onDownload,
}: StudioImageDetailModalProps) {
  const [imageSize, setImageSize] = useState<StudioImageDetailSize | null>(() => studioImageDetailNaturalSize(result));
  const [frameSize, setFrameSize] = useState<StudioImageDetailSize>({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<StudioImageDetailPoint>({ x: 0, y: 0 });
  const [panning, setPanning] = useState(false);
  const frameRef = useRef<HTMLElement | null>(null);
  const userAdjustedRef = useRef(false);
  const transformRef = useRef<{ zoom: number; pan: StudioImageDetailPoint }>({
    zoom: 1,
    pan: { x: 0, y: 0 },
  });
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const fitZoom = studioImageDetailFitZoom(imageSize, frameSize);
  const canPan = imageSize ? zoom > fitZoom + 0.01 : false;

  const imageDisplaySize = imageSize
    ? {
        width: Math.max(1, Math.round(imageSize.width * zoom)),
        height: Math.max(1, Math.round(imageSize.height * zoom)),
      }
    : null;

  const imageLayerStyle: CSSProperties | undefined = imageDisplaySize
    ? ({
        width: `${imageDisplaySize.width}px`,
        height: `${imageDisplaySize.height}px`,
        left: `${frameSize.width / 2 + pan.x - imageDisplaySize.width / 2}px`,
        top: `${frameSize.height / 2 + pan.y - imageDisplaySize.height / 2}px`,
      } as CSSProperties)
    : undefined;

  useEffect(() => {
    userAdjustedRef.current = false;
    transformRef.current = { zoom: 1, pan: { x: 0, y: 0 } };
    dragRef.current = null;
    setImageSize(studioImageDetailNaturalSize(result));
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setPanning(false);
  }, [result.id, result.width, result.height]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return undefined;
    const updateFrameSize = () => {
      setFrameSize({ width: frame.clientWidth, height: frame.clientHeight });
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

  useEffect(() => {
    if (!imageSize || !frameSize.width || !frameSize.height) return;
    if (!userAdjustedRef.current) {
      applyTransform(fitZoom, { center: true, userAdjusted: false });
    }
  }, [imageSize?.width, imageSize?.height, frameSize.width, frameSize.height, fitZoom]);

  function applyTransform(
    nextZoom: number,
    options?: {
      anchor?: StudioImageDetailPoint;
      center?: boolean;
      userAdjusted?: boolean;
    },
  ) {
    if (options?.userAdjusted !== false) {
      userAdjustedRef.current = true;
    }
    const clampedZoom = clampStudioImageDetailZoom(nextZoom);
    const currentTransform = transformRef.current;
    let nextPan = currentTransform.pan;

    if (options?.center || !imageSize || !frameSize.width || !frameSize.height) {
      nextPan = { x: 0, y: 0 };
    } else if (options?.anchor) {
      nextPan = scaleStudioImagePanAroundAnchor(
        options.anchor,
        currentTransform.pan,
        imageSize,
        frameSize,
        currentTransform.zoom,
        clampedZoom,
      );
    } else {
      nextPan = scaleStudioImagePanAroundCenter(currentTransform.pan, currentTransform.zoom, clampedZoom);
    }

    const constrainedPan = constrainStudioImageDetailPan(nextPan, imageSize, frameSize, clampedZoom);
    transformRef.current = { zoom: clampedZoom, pan: constrainedPan };
    setZoom(clampedZoom);
    setPan(constrainedPan);
  }

  function toggleZoomAtPoint(event: ReactMouseEvent<HTMLElement>) {
    if (!imageSize) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    const anchor = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    if (transformRef.current.zoom > fitZoom + 0.04) {
      applyTransform(fitZoom, { center: true });
      return;
    }
    applyTransform(Math.max(1, fitZoom * 2.5), { anchor });
  }

  function zoomWithWheel(event: ReactWheelEvent<HTMLElement>) {
    if (!imageSize) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    const anchor = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    const clampedDelta = clampNumber(
      event.deltaY,
      -STUDIO_IMAGE_DETAIL_MAX_WHEEL_DELTA,
      STUDIO_IMAGE_DETAIL_MAX_WHEEL_DELTA,
    );
    const factor = Math.exp(-clampedDelta * STUDIO_IMAGE_DETAIL_WHEEL_INTENSITY);
    applyTransform(transformRef.current.zoom * factor, { anchor });
  }

  function startPan(event: ReactPointerEvent<HTMLElement>) {
    if (!canPan || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: transformRef.current.pan.x,
      originY: transformRef.current.pan.y,
    };
    setPanning(true);
  }

  function movePan(event: ReactPointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    userAdjustedRef.current = true;
    const nextPan = {
      x: drag.originX + (event.clientX - drag.startX),
      y: drag.originY + (event.clientY - drag.startY),
    };
    const constrainedPan = constrainStudioImageDetailPan(nextPan, imageSize, frameSize, transformRef.current.zoom);
    transformRef.current.pan = constrainedPan;
    setPan(constrainedPan);
  }

  function stopPan(event: ReactPointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragRef.current = null;
    setPanning(false);
  }

  const specLabel = `${result.ratio} · ${result.resolution}${result.width && result.height ? ` · ${Math.round(result.width)}x${Math.round(result.height)}` : ''}`;

  return (
    <div className="studio-image-detail-backdrop" role="presentation" onClick={onClose}>
      <section
        className="studio-image-detail"
        role="dialog"
        aria-modal="true"
        aria-label="生成图片详情"
        onClick={(event) => event.stopPropagation()}
      >
        <button className="studio-image-detail__close" type="button" onClick={onClose}>
          <X size={18} />
          关闭
        </button>
        <div className="studio-image-detail__actions">
          <button type="button" onClick={() => void onDownload(result)}>
            <Download size={16} />
            下载原图
          </button>
        </div>
        <figure
          ref={frameRef}
          className={[
            'studio-image-detail__viewer',
            canPan ? 'is-zoomed' : '',
            panning ? 'is-panning' : '',
          ].filter(Boolean).join(' ')}
          onWheel={zoomWithWheel}
          onDoubleClick={toggleZoomAtPoint}
          onPointerDown={startPan}
          onPointerMove={movePan}
          onPointerUp={stopPan}
          onPointerCancel={stopPan}
          onLostPointerCapture={stopPan}
        >
          <div className="studio-image-detail__image-layer" style={imageLayerStyle}>
            <img
              src={result.dataUrl}
              alt="生成图片详情"
              draggable={false}
              onLoad={(event) => {
                const image = event.currentTarget;
                const nextImageSize = {
                  width: image.naturalWidth || result.width || image.clientWidth,
                  height: image.naturalHeight || result.height || image.clientHeight,
                };
                if (nextImageSize.width > 0 && nextImageSize.height > 0) {
                  setImageSize((current) => (
                    current && current.width === nextImageSize.width && current.height === nextImageSize.height
                      ? current
                      : nextImageSize
                  ));
                }
              }}
            />
          </div>
          <span className="studio-image-detail__zoom-status">{Math.round(zoom * 100)}%</span>
        </figure>
        <aside>
          <h2>生成图片详情</h2>
          <dl>
            <div>
              <dt>供应商</dt>
              <dd>{result.providerLabel}</dd>
            </div>
            <div>
              <dt>模型</dt>
              <dd>{imageModelDisplayLabel(result.model)}</dd>
            </div>
            <div>
              <dt>规格</dt>
              <dd>{specLabel}</dd>
            </div>
            <div>
              <dt>时间</dt>
              <dd>
                {formatResultTime(result.createdAt)}
                <small className="studio-image-detail__duration">耗时 {formatDurationMs(result.durationMs)}</small>
              </dd>
            </div>
          </dl>
          <label>
            <span>完整提示词</span>
            <textarea readOnly value={result.prompt} />
          </label>
        </aside>
      </section>
    </div>
  );
}
