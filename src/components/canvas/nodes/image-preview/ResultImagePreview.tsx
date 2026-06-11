import { Download } from 'lucide-react';
import type { PointerEvent } from 'react';
import { memo } from 'react';
import type { CanvasNodeData } from '../../../../types';
import type { ImageAssetRecord } from '../../../../utils/assetRepository';
import { CanvasAssetPreview } from './CanvasAssetPreview';

interface ResultImagePreviewProps {
  node: CanvasNodeData;
  onOpen: (assetId: string, title: string) => void;
  onDownload: (assetId: string, title: string) => void;
  onAssetReady?: (asset: ImageAssetRecord) => void;
  preferRaster?: boolean;
}

function stopImagePreviewInput(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

export const ResultImagePreview = memo(function ResultImagePreview({
  node,
  onOpen,
  onDownload,
  onAssetReady,
  preferRaster = false,
}: ResultImagePreviewProps) {
  return (
    <div
      className={`result-image-preview ${node.assetId ? 'is-zoomable' : ''}`}
      title={node.assetId ? '双击放大预览' : undefined}
      onDoubleClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (node.assetId) {
          onOpen(node.assetId, node.title);
        }
      }}
    >
      <CanvasAssetPreview
        assetId={node.assetId}
        alt={node.title}
        onOpen={onOpen}
        onAssetReady={onAssetReady}
        preferRaster={preferRaster}
      />
      {node.assetId ? (
        <button
          className="image-node-download"
          type="button"
          title="下载图片"
          onPointerDown={stopImagePreviewInput}
          onClick={(event) => {
            event.stopPropagation();
            onDownload(node.assetId!, node.title);
          }}
        >
          <Download size={15} />
        </button>
      ) : null}
    </div>
  );
});
