import { Image as ImageIcon, Video as VideoIcon } from 'lucide-react';
import type { CSSProperties } from 'react';
import { memo, useEffect, useId, useRef, useState } from 'react';
import { useCanvasRasterImageLayerEnabled } from '../../../../canvas/image-layer/rasterImageLayerContext';
import { useRegisterCanvasRasterImageSlot } from '../../../../canvas/image-layer/rasterImageStore';
import {
  getCachedCanvasImageAsset,
  getCachedCanvasImageSource,
  getCachedCanvasImageThumbnail,
  getCachedCanvasPreviewAsset,
  releaseCachedCanvasImageSource,
} from '../../../../stores/canvasAssetStore';
import { markCanvasPerf, measureCanvasPerf } from '../../../../utils/canvasPerf';
import type { ImageAssetRecord } from '../../../../utils/assetRepository';

interface CanvasAssetPreviewProps {
  assetId?: string;
  alt: string;
  onOpen?: (assetId: string, title: string) => void;
  onAssetReady?: (asset: ImageAssetRecord) => void;
  renderMode?: 'preview' | 'full';
  imageStyle?: CSSProperties;
  preferRaster?: boolean;
}

function getCachedImageAsset(assetId?: string) {
  return getCachedCanvasImageAsset(assetId);
}

function getCachedImageThumbnail(assetId?: string, options?: { generateIfMissing?: boolean }) {
  return getCachedCanvasImageThumbnail(assetId, options);
}

function getCachedImageSource(asset: ImageAssetRecord, renderMode: 'preview' | 'full') {
  return getCachedCanvasImageSource(asset, renderMode);
}

function releaseCachedImageSource(source?: string) {
  releaseCachedCanvasImageSource(source);
}

function getCachedPreviewAsset(asset: ImageAssetRecord) {
  return getCachedCanvasPreviewAsset(asset);
}

export const CanvasAssetPreview = memo(function CanvasAssetPreview({
  assetId,
  alt,
  onOpen,
  onAssetReady,
  renderMode = 'preview',
  imageStyle,
  preferRaster = false,
}: CanvasAssetPreviewProps) {
  const [asset, setAsset] = useState<ImageAssetRecord | undefined>();
  const [source, setSource] = useState<string | undefined>();
  const lastOpenPointerDownRef = useRef(0);
  const mountedRef = useRef(false);
  const activeAssetIdRef = useRef<string | undefined>(assetId);
  const fullSourceFallbackRef = useRef(false);
  const fallbackSourcesRef = useRef<string[]>([]);
  const rasterSlotId = useId();
  const rasterSlotRef = useRef<HTMLDivElement | null>(null);
  const rasterLayerEnabled = useCanvasRasterImageLayerEnabled();
  const useRasterSlot = preferRaster && rasterLayerEnabled && renderMode === 'preview' && Boolean(assetId);

  useRegisterCanvasRasterImageSlot({
    enabled: useRasterSlot,
    slotId: rasterSlotId,
    assetId,
    alt,
    elementRef: rasterSlotRef,
  });

  useEffect(() => {
    let mounted = true;
    const acquiredSources: string[] = [];
    mountedRef.current = true;
    activeAssetIdRef.current = assetId;
    fullSourceFallbackRef.current = false;
    releaseFallbackSources();
    const assignSource = (nextSource: string) => {
      acquiredSources.push(nextSource);
      if (mounted) {
        setSource(nextSource);
      } else {
        releaseCachedImageSource(nextSource);
      }
    };
    setAsset(undefined);
    setSource(undefined);
    markCanvasPerf(`assetPreview.load.${assetId ?? 'empty'}`);
    if (useRasterSlot) {
      const loadAsset = getCachedImageThumbnail(assetId, { generateIfMissing: false });
      loadAsset
        .then((record) => record ?? getCachedImageAsset(assetId))
        .then((record) => {
          measureCanvasPerf('CanvasAssetPreview.assetLoad', `assetPreview.load.${assetId ?? 'empty'}`);
          if (!mounted) {
            return;
          }
          setAsset(record);
          if (record) {
            if (!record.thumbnailDataUrl && !record.previewDataUrl) {
              void getCachedPreviewAsset(record).catch(() => undefined);
            }
            const width = record.thumbnailWidth ?? record.previewWidth ?? record.width;
            const height = record.thumbnailHeight ?? record.previewHeight ?? record.height;
            if (onAssetReady) {
              onAssetReady(width && height ? { ...record, width, height } : record);
            }
          }
        })
        .catch(() => {
          if (mounted) {
            setAsset(undefined);
          }
        });
      return () => {
        mounted = false;
        mountedRef.current = false;
        releaseFallbackSources();
      };
    }

    const loadAsset = renderMode === 'preview'
      ? getCachedImageThumbnail(assetId, { generateIfMissing: false }).then((record) => record ?? getCachedImageAsset(assetId))
      : getCachedImageAsset(assetId);

    loadAsset
      .then(async (record) => {
        measureCanvasPerf('CanvasAssetPreview.assetLoad', `assetPreview.load.${assetId ?? 'empty'}`);
        if (mounted) {
          setAsset(record);
        }
        if (!record) {
          return;
        }
        markCanvasPerf(`assetPreview.source.${record.id}`);
        if (renderMode === 'preview' && !record.thumbnailDataUrl && !record.previewDataUrl) {
          const fallbackSource = await getCachedImageSource(record, 'preview');
          assignSource(fallbackSource);
          void getCachedPreviewAsset(record)
            .then(async (upgraded) => {
              const previewSource = await getCachedImageSource(upgraded, 'preview');
              measureCanvasPerf('CanvasAssetPreview.previewSource', `assetPreview.source.${record.id}`);
              if (mounted) {
                setAsset(upgraded);
              }
              assignSource(previewSource);
            })
            .catch(() => undefined);
        } else {
          const nextSource = await getCachedImageSource(record, renderMode);
          measureCanvasPerf('CanvasAssetPreview.previewSource', `assetPreview.source.${record.id}`);
          assignSource(nextSource);
        }
      })
      .catch(() => {
        if (mounted) {
          setAsset(undefined);
          setSource(undefined);
        }
      });
    return () => {
      mounted = false;
      mountedRef.current = false;
      acquiredSources.forEach((sourceValue) => releaseCachedImageSource(sourceValue));
      acquiredSources.length = 0;
      releaseFallbackSources();
    };
  }, [assetId, renderMode, useRasterSlot]);

  function releaseFallbackSources() {
    fallbackSourcesRef.current.forEach((sourceValue) => releaseCachedImageSource(sourceValue));
    fallbackSourcesRef.current = [];
  }

  async function fallbackToFullSource(failedSource?: string) {
    if (renderMode !== 'preview' || !asset || fullSourceFallbackRef.current) {
      return;
    }
    fullSourceFallbackRef.current = true;
    try {
      const targetAssetId = asset.id;
      const fullAsset = await getCachedImageAsset(targetAssetId).catch(() => undefined) ?? asset;
      const fullSource = await getCachedImageSource(fullAsset, 'full');
      if (!mountedRef.current || activeAssetIdRef.current !== targetAssetId) {
        releaseCachedImageSource(fullSource);
        return;
      }
      if (fullSource === failedSource) {
        releaseCachedImageSource(fullSource);
        return;
      }
      fallbackSourcesRef.current.push(fullSource);
      setAsset(fullAsset);
      setSource(fullSource);
    } catch {
      // A broken preview should not break node rendering; keep the placeholder.
    }
  }

  function openPreview() {
    if (onOpen && asset) {
      onOpen(asset.id, alt);
    }
  }

  function reportAssetReady(width?: number, height?: number) {
    if (!onAssetReady || !asset) {
      return;
    }
    onAssetReady(width && height ? { ...asset, width, height } : asset);
  }

  if (useRasterSlot) {
    return (
      <div
        ref={rasterSlotRef}
        className={`free-image free-image--raster-slot ${onOpen ? 'is-zoomable' : ''}`.trim()}
        role={onOpen ? 'button' : 'img'}
        aria-label={alt}
        title={onOpen ? '双击放大预览' : undefined}
        tabIndex={onOpen ? 0 : undefined}
        style={imageStyle}
        onPointerDown={(event) => {
          if (!onOpen || event.button !== 0) {
            return;
          }

          const elapsed = event.timeStamp - lastOpenPointerDownRef.current;
          lastOpenPointerDownRef.current = event.timeStamp;
          if (elapsed > 0 && elapsed <= 360) {
            event.preventDefault();
            event.stopPropagation();
            lastOpenPointerDownRef.current = 0;
            openPreview();
          }
        }}
        onClick={(event) => {
          if (event.detail < 2) {
            return;
          }
          event.stopPropagation();
          if (onOpen) {
            openPreview();
          }
        }}
        onDoubleClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!onOpen) {
            return;
          }
          openPreview();
        }}
      />
    );
  }

  if (!asset || !source) {
    return (
      <div className="free-image-placeholder">
        {asset?.mimeType?.startsWith('video/') ? <VideoIcon size={34} /> : <ImageIcon size={34} />}
      </div>
    );
  }

  if (asset.mimeType.startsWith('video/')) {
    return (
      <video
        className="free-image free-video-preview"
        src={source}
        controls
        playsInline
        preload="metadata"
        draggable={false}
        title={alt}
        style={imageStyle}
        onLoadedMetadata={(event) => {
          reportAssetReady(event.currentTarget.videoWidth, event.currentTarget.videoHeight);
        }}
        onPointerDown={(event) => {
          event.stopPropagation();
        }}
        onDoubleClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
      />
    );
  }

  return (
    <img
      className={`free-image ${onOpen ? 'is-zoomable' : ''}`.trim()}
      src={source}
      alt={alt}
      draggable={false}
      title={onOpen ? '双击放大预览' : undefined}
      style={imageStyle}
      onLoad={(event) => {
        reportAssetReady(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight);
      }}
      onError={() => {
        void fallbackToFullSource(source);
      }}
      onDragStart={(event) => event.preventDefault()}
      decoding="async"
      onPointerDown={(event) => {
        if (!onOpen || event.button !== 0) {
          return;
        }

        const elapsed = event.timeStamp - lastOpenPointerDownRef.current;
        lastOpenPointerDownRef.current = event.timeStamp;
        if (elapsed > 0 && elapsed <= 360) {
          event.preventDefault();
          event.stopPropagation();
          lastOpenPointerDownRef.current = 0;
          openPreview();
        }
      }}
      onClick={(event) => {
        if (event.detail < 2) {
          return;
        }
        event.stopPropagation();
        if (onOpen) {
          openPreview();
        }
      }}
      onDoubleClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!onOpen) {
          return;
        }
        openPreview();
      }}
    />
  );
});
