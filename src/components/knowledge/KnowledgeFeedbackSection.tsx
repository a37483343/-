import { ThumbsDown, ThumbsUp } from 'lucide-react';
import type { KnowledgeRecord } from '../../knowledge/panel/knowledgePanelServices';

interface KnowledgeFeedbackSectionProps {
  records: KnowledgeRecord[];
  feedbackTargetId: string;
  feedbackNote: string;
  feedbackDisabled: boolean;
  setFeedbackTargetId: (value: string) => void;
  setFeedbackNote: (value: string) => void;
  saveFeedback: (rating: 'positive' | 'negative' | 'neutral') => void;
}

export function KnowledgeFeedbackSection({
  records,
  feedbackTargetId,
  feedbackNote,
  feedbackDisabled,
  setFeedbackTargetId,
  setFeedbackNote,
  saveFeedback,
}: KnowledgeFeedbackSectionProps) {
  return (
            <div className="knowledge-module-scroll knowledge-feedback-box">
              <select value={feedbackTargetId} onChange={(event) => setFeedbackTargetId(event.target.value)}>
                <option value="">反馈对象：选中节点或选择 Agent 输出</option>
                {records.filter((record) => record.type === 'agent-output').map((record) => (
                  <option key={record.id} value={record.id}>{record.title}</option>
                ))}
              </select>
              <input value={feedbackNote} placeholder="反馈备注，可选" onChange={(event) => setFeedbackNote(event.target.value)} />
              <div>
                <button type="button" disabled={feedbackDisabled} onClick={() => saveFeedback('positive')}><ThumbsUp size={13} /> 满意</button>
                <button type="button" disabled={feedbackDisabled} onClick={() => saveFeedback('negative')}><ThumbsDown size={13} /> 不满意</button>
              </div>
            </div>
  );
}
