import { RefreshCw } from 'lucide-react';
import type { KnowledgeClassificationSuggestion } from '../../knowledge/panel/knowledgePanelServices';
import type { KnowledgeClassificationProgress } from '../../knowledge/panel/knowledgePanelClassificationWorkflow';
import { categoryOption, domainOption, typeLabel } from '../../knowledge/panel/knowledgePanelModel';

interface KnowledgeClassificationPanelProps {
  loading: boolean;
  summary: string;
  progress?: KnowledgeClassificationProgress;
  suggestions: KnowledgeClassificationSuggestion[];
  onApplySuggestion: (suggestion: KnowledgeClassificationSuggestion) => void;
  onSkipSuggestion: (suggestion: KnowledgeClassificationSuggestion) => void;
}

export function KnowledgeClassificationPanel({
  loading,
  summary,
  progress,
  suggestions,
  onApplySuggestion,
  onSkipSuggestion,
}: KnowledgeClassificationPanelProps) {
  if (!summary && !suggestions.length) {
    return null;
  }

  return (
    <div className="knowledge-classification-panel">
      <div className="knowledge-classification-header">
        <div>
          <strong>AI 分类整理</strong>
          <span>{summary || `${suggestions.length} 条建议待确认`}</span>
        </div>
        {loading ? <RefreshCw className="is-spinning" size={14} /> : null}
      </div>
      {progress ? (
        <div className="knowledge-classification-progress">
          <div>
            <span>
              {progress.stopped ? '已停止' : loading ? '分析中' : '已完成'}
              {' '}
              {progress.current} / {progress.total}
            </span>
            <small>
              自动应用 {progress.autoApplied} 条
              {progress.pending ? ` / 待确认 ${progress.pending} 条` : ''}
              {progress.failures ? ` / 失败 ${progress.failures} 条` : ''}
              {progress.totalBatches && progress.totalBatches > 1 ? ` / 批次 ${progress.currentBatch ?? 0}/${progress.totalBatches}` : ''}
            </small>
          </div>
          <div className={`knowledge-classification-progressbar ${loading ? 'is-active' : ''}`} aria-hidden="true">
            <i style={{ width: `${Math.max(0, Math.min(100, (progress.current / Math.max(1, progress.total)) * 100))}%` }} />
          </div>
          {progress.currentTitle ? <p>{progress.currentTitle}</p> : null}
        </div>
      ) : null}
      {suggestions.length ? (
        <div className="knowledge-classification-list">
          {suggestions.map((suggestion) => (
            <article className="knowledge-classification-item" key={suggestion.recordId}>
              <div>
                <strong>{suggestion.title}</strong>
                <small>
                  {domainOption(suggestion.domain).label} / {categoryOption(suggestion.category).label} / {typeLabel(suggestion.type)} / {(suggestion.confidence * 100).toFixed(0)}%
                </small>
                <p>{suggestion.reason}</p>
              </div>
              <div>
                <button type="button" onClick={() => onApplySuggestion(suggestion)}>应用建议</button>
                <button type="button" onClick={() => onSkipSuggestion(suggestion)}>跳过</button>
              </div>
            </article>
          ))}
        </div>
      ) : null}
    </div>
  );
}
