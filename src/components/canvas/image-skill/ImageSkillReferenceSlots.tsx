import { Eye, ImagePlus, Link2, LoaderCircle, X } from 'lucide-react';
import { CanvasAssetPreview } from '../nodes/image-preview/CanvasAssetPreview';

export type ImageSkillReferenceSlot = 'product' | 'style' | 'scene';

interface ImageSkillReferenceSlotsProps {
  productAssetId?: string;
  styleAssetId?: string;
  sceneAssetId?: string;
  directAssetIds: string[];
  connectedAssetIds: string[];
  totalCount: number;
  uploading: boolean;
  onUploadSlot: (slot: ImageSkillReferenceSlot) => void;
  onRemoveSlot: (slot: ImageSkillReferenceSlot, assetId: string) => void;
  onPreviewConnected: (assetId: string) => void;
}

function SlotPreview({ assetId, alt }: { assetId: string; alt: string }) {
  return (
    <CanvasAssetPreview
      assetId={assetId}
      alt={alt}
      imageStyle={{ width: '100%', height: '100%', objectFit: 'cover' }}
    />
  );
}

export function ImageSkillReferenceSlots({
  productAssetId,
  styleAssetId,
  sceneAssetId,
  directAssetIds,
  connectedAssetIds,
  totalCount,
  uploading,
  onUploadSlot,
  onRemoveSlot,
  onPreviewConnected,
}: ImageSkillReferenceSlotsProps) {
  const assignedIds = new Set([productAssetId, styleAssetId, sceneAssetId].filter(Boolean));
  const retainedCount = directAssetIds.filter((assetId) => !assignedIds.has(assetId)).length;
  const capacityReached = totalCount >= 6;

  function renderSecondarySlot(
    slot: Exclude<ImageSkillReferenceSlot, 'product'>,
    label: string,
    assetId?: string,
  ) {
    if (!assetId) {
      return (
        <button
          className="image-skill-reference-slot image-skill-reference-slot--add"
          type="button"
          disabled={uploading || capacityReached}
          onClick={() => onUploadSlot(slot)}
        >
          {uploading ? <LoaderCircle className="is-spinning" size={15} /> : <ImagePlus size={15} />}
          <span><strong>{label}</strong><small>可选</small></span>
        </button>
      );
    }

    return (
      <article className="image-skill-reference-slot has-asset">
        <button type="button" className="image-skill-reference-slot__preview" onClick={() => onUploadSlot(slot)} aria-label={`替换${label}`}>
          <SlotPreview assetId={assetId} alt={label} />
        </button>
        <span><strong>{label}</strong><small>已上传</small></span>
        <button className="image-skill-reference-slot__remove" type="button" title={`移除${label}`} aria-label={`移除${label}`} onClick={() => onRemoveSlot(slot, assetId)}>
          <X size={14} aria-hidden="true" />
        </button>
      </article>
    );
  }

  return (
    <div className="image-skill-reference-inputs">
      {productAssetId ? (
        <article className="image-skill-reference-primary">
          <button type="button" className="image-skill-reference-primary__preview" onClick={() => onUploadSlot('product')} aria-label="替换商品主体图">
            <SlotPreview assetId={productAssetId} alt="商品主体图" />
          </button>
          {directAssetIds.includes(productAssetId) ? (
            <button
              type="button"
              className="image-skill-reference-primary__remove"
              title="删除商品主体图"
              aria-label="删除商品主体图"
              onClick={() => onRemoveSlot('product', productAssetId)}
            >
              <X size={15} aria-hidden="true" />
            </button>
          ) : null}
          <button type="button" className="image-skill-reference-primary__label" onClick={() => onUploadSlot('product')} aria-label={'\u66ff\u6362\u5546\u54c1\u4e3b\u4f53\u56fe'}>
            <span><strong>商品主体图</strong><small>{directAssetIds.includes(productAssetId) ? '已上传' : '来自画布'}</small></span>
          </button>
        </article>
      ) : (
        <button
          className="image-skill-reference-primary image-skill-reference-primary--empty"
          type="button"
          disabled={uploading || capacityReached}
          onClick={() => onUploadSlot('product')}
        >
          {uploading ? <LoaderCircle className="is-spinning" size={20} /> : <ImagePlus size={20} />}
          <strong>上传商品主体图</strong>
          <small>PNG、JPG、WebP</small>
        </button>
      )}

      <div className="image-skill-reference-secondary">
        <div className="image-skill-reference-secondary__row">
          {renderSecondarySlot('style', '风格参考', styleAssetId)}
          {renderSecondarySlot('scene', '场景参考', sceneAssetId)}
        </div>
        <div className={`image-skill-canvas-reference ${connectedAssetIds.length ? 'has-assets' : ''}`}>
          <span className="image-skill-canvas-reference__icon"><Link2 size={15} /></span>
          <span><strong>画布连接素材</strong><small>{connectedAssetIds.length ? `已连接 ${connectedAssetIds.length} 张` : '可从无限画布连线输入'}</small></span>
          {connectedAssetIds[0] ? (
            <button type="button" onClick={() => onPreviewConnected(connectedAssetIds[0])}><Eye size={13} /> 查看</button>
          ) : null}
        </div>
        {retainedCount > 0 ? <small className="image-skill-reference-retained">另有 {retainedCount} 张历史参考素材已保留</small> : null}
      </div>
    </div>
  );
}
