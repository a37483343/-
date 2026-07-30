import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { GenerationReviewSelection } from '../../../../../canvas/features/generation-review/useGenerationReviewSelection';
import type { CanvasGenerationHistoryItem, CanvasNodeData } from '../../../../../types';

vi.mock('../../image-preview/CanvasAssetPreview', async () => {
  const { createElement: createMockElement } = await import('react');

  return {
    CanvasAssetPreview: ({ assetId, onOpen }: { assetId?: string; onOpen?: unknown }) => createMockElement('div', {
      'data-preview-asset': assetId,
      'data-preview-openable': onOpen ? 'true' : 'false',
    }),
  };
});

import { InlineGenerationResultReview } from './InlineGenerationResultReview';

const node = {
  id: 'generator-1',
  type: 'generator',
  title: '生成结果',
  outputAssetIds: ['result-asset'],
} as CanvasNodeData;

const selectedItem = {
  id: 'history-1',
  assetId: 'result-asset',
  referenceAssetIds: ['reference-asset'],
} as CanvasGenerationHistoryItem;

const reviewSelection: GenerationReviewSelection = {
  itemCount: 1,
  selectedIndex: 0,
  selectedItem,
  selectRelativeItem: () => undefined,
};

function renderReview(open: boolean) {
  return renderToStaticMarkup(createElement(InlineGenerationResultReview, {
    node,
    selected: true,
    isDragging: false,
    open,
    reviewSelection,
    onOpenChange: () => undefined,
    onOpenImagePreview: () => undefined,
  }));
}

describe('InlineGenerationResultReview', () => {
  it('keeps the generated result openable while result details are closed', () => {
    const markup = renderReview(false);

    expect(markup).toContain('data-preview-asset="result-asset"');
    expect(markup).toContain('data-preview-openable="true"');
  });

  it('keeps both comparison images openable in result details', () => {
    const markup = renderReview(true);

    expect(markup).toContain('data-preview-asset="reference-asset"');
    expect(markup).toContain('data-preview-asset="result-asset"');
    expect(markup.match(/data-preview-openable="true"/g)).toHaveLength(2);
  });
});
