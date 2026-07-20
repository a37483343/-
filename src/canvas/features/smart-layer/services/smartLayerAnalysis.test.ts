import { describe, expect, it } from 'vitest';
import { parseSmartLayerVisionResponse } from './smartLayerAnalysis';

describe('smart layer vision response parser', () => {
  it('normalizes percent coordinates and text styles', () => {
    const result = parseSmartLayerVisionResponse({
      width: 1000,
      height: 500,
      now: '2026-07-19T00:00:00.000Z',
      content: `\`\`\`json
        {"texts":[{"text":"AI Token","bounds":{"x":10,"y":20,"width":40,"height":12},"style":{"fontSize":42,"fontWeight":690,"color":"#FFF","textAlign":"center"},"confidence":0.94}],"objects":[{"label":"earbuds","bounds":{"x":0.5,"y":0.2,"width":0.4,"height":0.6},"confidence":0.91}]}
      \`\`\``,
    });

    expect(result.textLayers[0]).toMatchObject({
      text: 'AI Token',
      bounds: { x: 0.1, y: 0.2, width: 0.4, height: 0.12 },
      style: { fontSize: 42, fontWeight: 700, color: '#ffffff', textAlign: 'center' },
      confidence: 0.94,
    });
    expect(result.objectCandidates[0]).toMatchObject({ label: 'earbuds', confidence: 0.91 });
  });

  it('drops empty or invalid layers instead of persisting corrupt geometry', () => {
    const result = parseSmartLayerVisionResponse({
      width: 100,
      height: 100,
      content: '{"texts":[{"text":"","bounds":{"x":0,"y":0,"width":1,"height":1}},{"text":"ok","bounds":{"x":0,"y":0,"width":0,"height":0}}]}',
    });
    expect(result.textLayers).toEqual([]);
  });
});

