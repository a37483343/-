import { Eye, ImagePlus, Link2, LoaderCircle, Star, X } from 'lucide-react';
import { CanvasAssetPreview } from '../nodes/image-preview/CanvasAssetPreview';

interface ImageSkillReferenceSlotsProps {
  productAssetId?: string;
  styleAssetId?: string;
  sceneAssetId?: string;
  directAssetIds: string[];
  connectedAssetIds: string[];
  totalCount: number;
  maxCount: number;
  uploading: boolean;
  onUpload: () => void;
  onRemoveAsset: (assetId: string) => void;
  onSetPrimary: (assetId: string) => void;
  onPreviewAsset: (assetId: string, label: string) => void;
}

function uniqueAssetIds(...groups: Array<Array<string | undefined>>) {
  return [...new Set(groups.flat().filter((assetId): assetId is string => Boolean(assetId)))];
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
  maxCount,
  uploading,
  onUpload,
  onRemoveAsset,
  onSetPrimary,
  onPreviewAsset,
}: ImageSkillReferenceSlotsProps) {
  const capacityReached = totalCount >= maxCount;
  const directSet = new Set(directAssetIds);
  const connectedSet = new Set(connectedAssetIds);
  const orderedAssetIds = uniqueAssetIds(
    [productAssetId],
    directAssetIds,
    connectedAssetIds,
  );

  function roleLabel(assetId: string) {
    if (assetId === productAssetId) return '\u4e3b\u53c2\u8003';
    if (assetId === styleAssetId) return '\u98ce\u683c';
    if (assetId === sceneAssetId) return '\u573a\u666f';
    if (connectedSet.has(assetId)) return '\u753b\u5e03\u7d20\u6750';
    return '\u8865\u5145\u53c2\u8003';
  }

  if (!orderedAssetIds.length) {
    return (
      <button
        className="image-skill-reference-gallery__empty"
        type="button"
        disabled={uploading}
        onClick={onUpload}
      >
        <span>{uploading ? <LoaderCircle className="is-spinning" size={20} /> : <ImagePlus size={20} />}</span>
        <strong>{uploading ? '\u6b63\u5728\u6dfb\u52a0\u56fe\u7247' : '\u4e0a\u4f20\u53c2\u8003\u56fe\u7247'}</strong>
        <small>{'\u652f\u6301\u591a\u9009\u3001\u62d6\u62fd\u4e0a\u4f20 \u00b7 PNG\u3001JPG\u3001WebP'}</small>
      </button>
    );
  }

  return (
    <div className="image-skill-reference-gallery">
      <div className="image-skill-reference-gallery__grid" role="list" aria-label={'\u672c\u8f6e\u53c2\u8003\u7d20\u6750'}>
        {orderedAssetIds.map((assetId, index) => {
          const label = roleLabel(assetId);
          const primary = assetId === productAssetId;
          const connected = connectedSet.has(assetId);
          const removable = directSet.has(assetId) && !connected;
          return (
            <article
              className={'image-skill-reference-gallery__item' + (primary ? ' is-primary' : '')}
              key={assetId}
              role="listitem"
            >
              <button
                type="button"
                className="image-skill-reference-gallery__preview"
                aria-label={`${'\u9884\u89c8'}${label}${index + 1}`}
                onClick={() => onPreviewAsset(assetId, label)}
              >
                <SlotPreview assetId={assetId} alt={`${label}${index + 1}`} />
                <span className="image-skill-reference-gallery__role">
                  {connected ? <Link2 size={10} aria-hidden="true" /> : null}
                  {label}
                </span>
              </button>
              <div className="image-skill-reference-gallery__actions">
                {!primary ? (
                  <button
                    type="button"
                    className="is-set-primary"
                    title={'\u8bbe\u4e3a\u4e3b\u53c2\u8003\u56fe'}
                    aria-label={`${'\u5c06\u7b2c'}${index + 1}${'\u5f20\u56fe\u8bbe\u4e3a\u4e3b\u53c2\u8003\u56fe'}`}
                    onClick={() => onSetPrimary(assetId)}
                  >
                    <Star size={13} aria-hidden="true" />
                  </button>
                ) : null}
                {removable ? (
                  <button
                    type="button"
                    className="is-remove"
                    title={'\u79fb\u9664\u8fd9\u5f20\u56fe'}
                    aria-label={`${'\u79fb\u9664\u7b2c'}${index + 1}${'\u5f20\u53c2\u8003\u56fe'}`}
                    onClick={() => onRemoveAsset(assetId)}
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </article>
          );
        })}

        {!capacityReached ? (
          <button
            type="button"
            className="image-skill-reference-gallery__add"
            disabled={uploading}
            onClick={onUpload}
          >
            {uploading ? <LoaderCircle className="is-spinning" size={17} /> : <ImagePlus size={17} />}
            <span>{'\u7ee7\u7eed\u6dfb\u52a0'}</span>
          </button>
        ) : null}
      </div>

      <div className="image-skill-reference-gallery__summary">
        <span><Eye size={12} aria-hidden="true" /> {'AI \u5c06\u7ed3\u5408\u5168\u90e8\u56fe\u7247\u8bc6\u522b\u4e3b\u4f53\u3001\u89d2\u5ea6\u3001\u7ec6\u8282\u4e0e\u98ce\u683c'}</span>
        <b>{totalCount}/{maxCount}</b>
      </div>
    </div>
  );
}
