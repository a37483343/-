import { createKnowledgeId, upsertKnowledge } from './knowledgeStore';
import type { QualityFeedbackInput } from './types';

export function saveQualityFeedback(input: QualityFeedbackInput) {
  const title = input.rating === 'positive'
    ? 'Positive Agent result'
    : input.rating === 'negative'
      ? 'Negative Agent result'
      : 'Neutral Agent result';

  const feedback = upsertKnowledge({
    type: 'quality-feedback',
    title,
    content: [
      `Task: ${input.task}`,
      `Rating: ${input.rating}`,
      input.note ? `Note: ${input.note}` : '',
      `Result:\n${input.result}`,
    ].filter(Boolean).join('\n\n'),
    tags: ['feedback', input.rating, ...(input.rating === 'negative' ? ['avoid-rule'] : [])],
    summary: input.note || `${input.rating} feedback for Agent result`,
    relatedNodeIds: input.targetNodeId ? [input.targetNodeId] : [],
    metadata: {
      source: 'feedback',
      rating: input.rating,
      feedbackNote: input.note,
      sourceTask: input.task,
      sourceKnowledgeIds: input.targetKnowledgeId ? [input.targetKnowledgeId] : [],
    },
  }, input.projectId);

  if (input.rating === 'positive' && input.result.trim()) {
    upsertKnowledge({
      id: createKnowledgeId('accepted-case'),
      type: 'agent-output',
      title: 'Accepted Agent case',
      content: input.result,
      tags: ['accepted-case', 'agent-output', 'feedback'],
      summary: input.note || input.result.slice(0, 180),
      relatedNodeIds: input.targetNodeId ? [input.targetNodeId] : [],
      metadata: {
        source: 'feedback',
        rating: 'positive',
        feedbackNote: input.note,
        sourceTask: input.task,
        sourceKnowledgeIds: input.targetKnowledgeId ? [input.targetKnowledgeId, feedback.id] : [feedback.id],
      },
    }, input.projectId);
  }

  return feedback;
}
