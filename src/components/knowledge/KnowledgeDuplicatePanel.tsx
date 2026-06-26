import type { KnowledgeDuplicateGroup } from '../../knowledge/panel/knowledgePanelServices';
import {
  knowledgePreview,
  newestKnowledgeRecord,
  oldestKnowledgeRecord,
  typeLabel,
} from '../../knowledge/panel/knowledgePanelModel';

interface KnowledgeDuplicatePanelProps {
  auditSummary: string;
  groups: KnowledgeDuplicateGroup[];
  onRunAudit: () => void;
  onMergeGroup: (group: KnowledgeDuplicateGroup, targetId?: string) => void;
  onKeepRecord: (group: KnowledgeDuplicateGroup, record: KnowledgeDuplicateGroup['records'][number] | undefined, label: string) => void;
  onClearGroup: (groupId: string) => void;
}

export function KnowledgeDuplicatePanel({
  auditSummary,
  groups,
  onRunAudit,
  onMergeGroup,
  onKeepRecord,
  onClearGroup,
}: KnowledgeDuplicatePanelProps) {
  if (!auditSummary && !groups.length) {
    return null;
  }

  return (
    <div className="knowledge-duplicate-panel">
      <div className="knowledge-duplicate-header">
        <div>
          <strong>重复资料体检</strong>
          <span>{auditSummary || `${groups.length} 组疑似重复资料待处理`}</span>
        </div>
        <button type="button" onClick={onRunAudit}>重新扫描</button>
      </div>
      {groups.length ? (
        <div className="knowledge-duplicate-list">
          {groups.map((group) => {
            const newest = newestKnowledgeRecord(group.records);
            const oldest = oldestKnowledgeRecord(group.records);
            return (
              <article className="knowledge-duplicate-group" key={group.id}>
                <div className="knowledge-duplicate-group__summary">
                  <div>
                    <strong>{group.records.length} 条相似资料</strong>
                    <small>最高相似度 {(group.bestScore * 100).toFixed(0)}% / {group.reason}</small>
                  </div>
                  <div>
                    <button type="button" onClick={() => onMergeGroup(group, newest?.id)} disabled={!newest}>合并到最新</button>
                    <button type="button" onClick={() => onKeepRecord(group, newest, '保留最新')} disabled={!newest}>只保留最新</button>
                    <button type="button" onClick={() => onKeepRecord(group, oldest, '保留最早')} disabled={!oldest}>只保留最早</button>
                    <button type="button" onClick={() => onClearGroup(group.id)}>忽略</button>
                  </div>
                </div>
                <div className="knowledge-duplicate-records">
                  {group.records.map((record) => (
                    <div className={record.id === newest?.id ? 'is-newest' : ''} key={record.id}>
                      <strong>{record.title}</strong>
                      <small>
                        {typeLabel(record.type)} / 更新 {new Date(record.updatedAt).toLocaleString()}
                        {record.metadata?.ingestCount ? ` / 投喂 ${record.metadata.ingestCount} 次` : ''}
                      </small>
                      <p>{knowledgePreview(record)}</p>
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
