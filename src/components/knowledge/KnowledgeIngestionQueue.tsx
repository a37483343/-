import type {
  KnowledgeIngestionCandidate,
  KnowledgeIngestionDecision,
} from '../../knowledge/panel/knowledgePanelServices';
import { typeLabel } from '../../knowledge/panel/knowledgePanelModel';
import { decisionLabels } from '../../knowledge/panel/knowledgePanelIngestion';

interface KnowledgeIngestionQueueProps {
  candidates: KnowledgeIngestionCandidate[];
  onApplyHighConfidence: () => void;
  onApplyAll: () => void;
  onApplyCandidate: (candidate: KnowledgeIngestionCandidate, decision?: KnowledgeIngestionDecision) => void;
}

export function KnowledgeIngestionQueue({
  candidates,
  onApplyHighConfidence,
  onApplyAll,
  onApplyCandidate,
}: KnowledgeIngestionQueueProps) {
  if (!candidates.length) {
    return null;
  }

  return (
    <div className="knowledge-ingestion-queue">
      <div className="knowledge-ingestion-queue-header">
        <span>{candidates.length} 条识别结果</span>
        <div>
          <button type="button" onClick={onApplyHighConfidence}>应用高置信度</button>
          <button type="button" onClick={onApplyAll}>确认全部建议</button>
        </div>
      </div>
      {candidates.map((candidate) => (
        <article className={`knowledge-ingestion-item is-${candidate.decision}`} key={candidate.id}>
          <div>
            <span>{decisionLabels[candidate.decision]}</span>
            <strong>{candidate.normalized.title}</strong>
            <small>
              {typeLabel(candidate.normalized.type)}
              {' / '}
              置信度 {(candidate.confidence * 100).toFixed(0)}%
              {candidate.matches[0] ? ` / 命中：${candidate.matches[0].record.title}` : ''}
            </small>
          </div>
          <p>{candidate.reason}</p>
          <p>{candidate.normalized.summary}</p>
          <div className="knowledge-ingestion-actions">
            <button type="button" onClick={() => onApplyCandidate(candidate, 'create')}>新增</button>
            <button type="button" onClick={() => onApplyCandidate(candidate, 'merge')} disabled={!candidate.matches.length}>合并</button>
            <button type="button" onClick={() => onApplyCandidate(candidate, 'update')} disabled={!candidate.matches.length}>覆盖</button>
            <button type="button" onClick={() => onApplyCandidate(candidate, 'skip')}>跳过</button>
          </div>
        </article>
      ))}
    </div>
  );
}
