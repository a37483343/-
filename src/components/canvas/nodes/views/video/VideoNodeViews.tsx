import type { CanvasNodeViewModule } from '../types';

export const videoPreviewNodeView: CanvasNodeViewModule<'video'> = {
  type: 'video',
  renderPreview: ({ slots }) => slots?.renderGeneratorPreview?.() ?? slots?.renderEmptyPreview?.(),
};

export const videoNodeView = videoPreviewNodeView;
