import type { CanvasNodeViewModule } from '../types';

export const agentNodeView: CanvasNodeViewModule<'agent'> = {
  type: 'agent',
  renderPreview: ({ slots }) => slots?.renderEmptyPreview?.(),
  renderSelectedControls: ({ slots }) => slots?.renderAgentControls?.(),
};
