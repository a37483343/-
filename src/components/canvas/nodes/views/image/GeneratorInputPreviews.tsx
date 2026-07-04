import type { ReactNode } from 'react';
import { Image as ImageIcon, Type } from 'lucide-react';
import { compactGeneratorTextInput, type GeneratorTextInputSource } from '../../../../../canvas/generatorInputSources';

export function GeneratorReferencePreview({
  assetIds,
  renderAssetPreview,
}: {
  assetIds?: string[];
  renderAssetPreview: (assetId: string, alt: string) => ReactNode;
}) {
  const uniqueAssetIds = Array.from(new Set(assetIds ?? []));
  const visibleAssetIds = uniqueAssetIds.slice(0, 3);
  const hiddenCount = Math.max(0, uniqueAssetIds.length - visibleAssetIds.length);
  const referenceLabel = uniqueAssetIds.length ? `${uniqueAssetIds.length} 张参考图` : '添加参考图';
  const referenceTitle = uniqueAssetIds.length ? `${uniqueAssetIds.length} 张已连接参考图` : '连接图片节点后会在这里显示参考图预览';

  if (!visibleAssetIds.length) {
    return (
      <div className="generator-reference-status generator-reference-status--empty" title={referenceTitle}>
        <span className="generator-reference-stack" aria-hidden="true">
          <span className="generator-reference-stack-empty">
            <ImageIcon size={16} />
          </span>
        </span>
        <span className="generator-reference-status__label">{referenceLabel}</span>
      </div>
    );
  }

  return (
    <div
      className={`generator-reference-status ${uniqueAssetIds.length > 1 ? 'generator-reference-status--multiple' : 'generator-reference-status--single'}`}
      title={referenceTitle}
    >
      <span className="generator-reference-stack" aria-hidden="true">
        {visibleAssetIds.map((assetId) => (
          <span className="generator-reference-stack-thumb" key={assetId}>
            {renderAssetPreview(assetId, '已连接参考图')}
          </span>
        ))}
        {uniqueAssetIds.length > 1 ? (
          <span className="generator-reference-stack-count">
            {hiddenCount ? `+${hiddenCount}` : uniqueAssetIds.length}
          </span>
        ) : null}
      </span>
      <span className="generator-reference-status__label">{referenceLabel}</span>
    </div>
  );
}

export function GeneratorTextInputPreview({ sources }: { sources?: GeneratorTextInputSource[] }) {
  if (!sources?.length) {
    return null;
  }

  const visibleSources = sources.slice(0, 3);
  const hiddenCount = Math.max(0, sources.length - visibleSources.length);

  return (
    <div className="generator-text-inputs" aria-label="已连接文字输入">
      <div className="generator-text-inputs__header">
        <span>
          <Type size={13} />
          已连接文字
        </span>
        <small>{sources.length} 段</small>
      </div>
      <div className="generator-text-inputs__list">
        {visibleSources.map((source) => (
          <div
            className={`generator-text-source ${source.content ? '' : 'is-empty'}`.trim()}
            key={source.edgeId}
            title={`${source.title}\n${source.content || '暂无文字内容'}`}
          >
            <span className="generator-text-source__name">{source.title}</span>
            <span className="generator-text-source__excerpt">{compactGeneratorTextInput(source.content)}</span>
          </div>
        ))}
        {hiddenCount ? (
          <div className="generator-text-source generator-text-source--more">
            +{hiddenCount} 段文字
          </div>
        ) : null}
      </div>
    </div>
  );
}
