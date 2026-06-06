import type { PointerEvent } from 'react';
import { CheckCircle2 } from 'lucide-react';

export function GeneratedOutputSummary({
  assetIds,
  onOpen,
  onStopPointerDown,
}: {
  assetIds?: string[];
  onOpen: (assetId: string, title: string) => void;
  onStopPointerDown: (event: PointerEvent<HTMLElement>) => void;
}) {
  if (!assetIds?.length) {
    return null;
  }

  const latestAssetId = assetIds[0];
  if (!latestAssetId) {
    return null;
  }

  return (
    <div className="generated-strip generated-strip--summary">
      <span className="generated-strip__status" aria-hidden="true">
        <CheckCircle2 size={16} />
        已完成
      </span>
      <span className="generated-strip__copy">
        <strong>已生成 {assetIds.length} 张图片</strong>
        <span>结果图已作为图片节点放在画布上</span>
      </span>
      <button
        type="button"
        onPointerDown={onStopPointerDown}
        onClick={(event) => {
          event.stopPropagation();
          onOpen(latestAssetId, '生成图片');
        }}
      >
        预览最新
      </button>
    </div>
  );
}

