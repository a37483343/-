import { Check, Clock3, Eye, Plus, X } from 'lucide-react';
import type { CanvasGenerationHistoryItem } from '../../../types';
import { CanvasAssetPreview } from '../nodes/image-preview/CanvasAssetPreview';

interface ImageSkillHistoryDrawerProps {
  history: CanvasGenerationHistoryItem[];
  currentOutputAssetId?: string;
  onClose: () => void;
  onSelect: (item: CanvasGenerationHistoryItem) => void;
  onSetOutput: (item: CanvasGenerationHistoryItem) => void;
  onCreateNode: (item: CanvasGenerationHistoryItem) => void;
  onOpenPreview: (item: CanvasGenerationHistoryItem) => void;
}

function formatCreatedAt(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function ImageSkillHistoryDrawer({
  history,
  currentOutputAssetId,
  onClose,
  onSelect,
  onSetOutput,
  onCreateNode,
  onOpenPreview,
}: ImageSkillHistoryDrawerProps) {
  const successfulHistory = history
    .filter((item) => item.status === 'success' && item.assetId)
    .slice()
    .reverse();

  return (
    <div className="image-skill-history-backdrop" role="presentation" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <aside className="image-skill-history" role="dialog" aria-modal="true" aria-labelledby="image-skill-history-title" data-testid="image-skill-history">
        <header>
          <div><strong id="image-skill-history-title">任务历史</strong><small>{successfulHistory.length} 张已完成结果</small></div>
          <button type="button" title="关闭任务历史" aria-label="关闭任务历史" onClick={onClose}><X size={17} /></button>
        </header>
        <div className="image-skill-history__list">
          {successfulHistory.map((item, index) => {
            const currentOutput = item.assetId === currentOutputAssetId;
            return (
              <article key={item.id} className={currentOutput ? 'is-current' : ''}>
                <button className="image-skill-history__preview" type="button" onClick={() => onOpenPreview(item)} aria-label={`预览历史结果 ${index + 1}`}>
                  <CanvasAssetPreview assetId={item.assetId} alt={`历史结果 ${index + 1}`} imageStyle={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  <Eye size={14} />
                </button>
                <div className="image-skill-history__copy">
                  <div><strong>方案 {String(successfulHistory.length - index).padStart(2, '0')}</strong>{currentOutput ? <span><Check size={11} /> 当前采用</span> : null}</div>
                  <small><Clock3 size={11} /> {formatCreatedAt(item.createdAt)}</small>
                  <p>{item.model} · {item.aspectRatio}{item.imageSize ? ` · ${item.imageSize}` : ''}</p>
                  <div className="image-skill-history__actions">
                    <button type="button" onClick={() => { onSelect(item); onClose(); }}>定位结果</button>
                    <button type="button" onClick={() => onSetOutput(item)}><Check size={12} /> 采用</button>
                    <button type="button" onClick={() => onCreateNode(item)}><Plus size={12} /> 加入画布</button>
                  </div>
                </div>
              </article>
            );
          })}
          {!successfulHistory.length ? (
            <div className="image-skill-history__empty"><Clock3 size={24} /><strong>还没有历史结果</strong><p>完成第一次生成后，任务结果会自动保存在这里。</p></div>
          ) : null}
        </div>
        <footer>任务数据保存在当前项目中</footer>
      </aside>
    </div>
  );
}
