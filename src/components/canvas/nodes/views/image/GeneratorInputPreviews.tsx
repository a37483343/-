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
  const visibleAssetIds = uniqueAssetIds.slice(0, 4);
  const hiddenCount = Math.max(0, uniqueAssetIds.length - visibleAssetIds.length);

  if (!visibleAssetIds.length) {
    return (
      <div className="generator-thumb generator-thumb--empty" title="连接图片节点后会在这里显示参考图预览">
        <ImageIcon size={18} />
      </div>
    );
  }

  return (
    <div className="generator-thumb generator-thumb--references" title={`${uniqueAssetIds.length} 张已连接参考图`}>
      <div className={`generator-reference-grid generator-reference-grid--${visibleAssetIds.length}`}>
        {visibleAssetIds.map((assetId) => (
          <span className="generator-reference-thumb" key={assetId}>
            {renderAssetPreview(assetId, '连接参考图')}
          </span>
        ))}
      </div>
      {hiddenCount ? <span className="generator-reference-more">+{hiddenCount}</span> : null}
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

