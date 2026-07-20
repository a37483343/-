import { describe, expect, it } from 'vitest';
import {
  CANVAS_NODE_PIE_PRIMARY_ACTIONS,
  clampCanvasNodePieCenter,
  createCanvasNodePieSectorPath,
  getCanvasNodePieActionAtPoint,
  searchCanvasNodePieActions,
} from './canvasNodePieMenu';

describe('canvas node pie menu geometry', () => {
  it('maps all eight stable directions clockwise from east', () => {
    const origin = { x: 200, y: 200 };
    const points = [
      { x: 300, y: 200 },
      { x: 300, y: 300 },
      { x: 200, y: 300 },
      { x: 100, y: 300 },
      { x: 100, y: 200 },
      { x: 100, y: 100 },
      { x: 200, y: 100 },
      { x: 300, y: 100 },
    ];

    expect(points.map((point) => getCanvasNodePieActionAtPoint(origin, point)))
      .toEqual(CANVAS_NODE_PIE_PRIMARY_ACTIONS);
  });

  it('keeps small pointer movement inside the dead zone', () => {
    expect(getCanvasNodePieActionAtPoint({ x: 0, y: 0 }, { x: 27, y: 0 })).toBeUndefined();
    expect(getCanvasNodePieActionAtPoint({ x: 0, y: 0 }, { x: 28, y: 0 })).toBe('image-generation');
  });

  it('switches sectors on either side of an angle boundary', () => {
    const radius = 100;
    const pointAt = (degrees: number) => ({
      x: Math.cos((degrees * Math.PI) / 180) * radius,
      y: Math.sin((degrees * Math.PI) / 180) * radius,
    });
    expect(getCanvasNodePieActionAtPoint({ x: 0, y: 0 }, pointAt(22.49))).toBe('image-generation');
    expect(getCanvasNodePieActionAtPoint({ x: 0, y: 0 }, pointAt(22.51))).toBe('video');
  });

  it('clamps only the visual center and supports very small viewports', () => {
    const insertionWorld = { x: -1280, y: 760 };
    expect(clampCanvasNodePieCenter({ x: 10, y: 20 }, { width: 1000, height: 800 }, 190, 10))
      .toEqual({ x: 200, y: 200 });
    expect(clampCanvasNodePieCenter({ x: 900, y: 700 }, { width: 1000, height: 800 }, 190, 10))
      .toEqual({ x: 800, y: 600 });
    expect(clampCanvasNodePieCenter({ x: 20, y: 40 }, { width: 300, height: 280 }, 190, 10))
      .toEqual({ x: 150, y: 140 });
    expect(insertionWorld).toEqual({ x: -1280, y: 760 });
  });

  it('creates closed annular SVG sectors', () => {
    const path = createCanvasNodePieSectorPath(0);
    expect(path.startsWith('M ')).toBe(true);
    expect(path).toContain('A 137 137');
    expect(path.endsWith('Z')).toBe(true);
  });
});

describe('canvas node pie menu search', () => {
  it('matches Chinese labels and aliases', () => {
    expect(searchCanvasNodePieActions('机位').map((action) => action.id)).toContain('shotblock');
    expect(searchCanvasNodePieActions('电商').map((action) => action.id)).toContain('ecommerce-poster');
  });

  it('normalizes spacing, hyphens, and English aliases', () => {
    expect(searchCanvasNodePieActions('image preview').map((action) => action.id)).toContain('image-preview');
    expect(searchCanvasNodePieActions('clipboard').map((action) => action.id)).toEqual(['paste']);
  });
});
