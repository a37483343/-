import { describe, expect, it } from 'vitest';
import type { CanvasLoopState } from '../../../types';
import {
  evaluateLoopPrompt,
  replaceLoopTokens,
  sliceLoopImageAssets,
  splitTextIntoPromptItems,
} from './loopHelpers';

describe('loopHelpers', () => {
  describe('replaceLoopTokens', () => {
    it('replaces [计数], [总数], [进度] correctly', () => {
      const template = 'Image [计数] of [总数], progress [进度]';
      expect(replaceLoopTokens(template, 1, 5, 1, 5)).toBe(
        'Image 1 of 5, progress 1/5',
      );
    });

    it('supports Chinese bracket 《计数》, 《总数》, 《进度》', () => {
      const template = '分镜《计数》 / 《总数》 (《进度》)';
      expect(replaceLoopTokens(template, 3, 10, 3, 10)).toBe(
        '分镜3 / 10 (3/10)',
      );
    });
  });

  describe('evaluateLoopPrompt', () => {
    it('replaces tokens based on round and loopStart', () => {
      const state: CanvasLoopState = {
        count: 5,
        mode: 'serial',
        enableImage: true,
        enablePrompt: true,
        batchSize: 1,
        variablePrompt: 'Cinematic robot angle [计数]',
        loopStart: 1,
      };

      expect(evaluateLoopPrompt(state, 1)).toBe(
        'Cinematic robot angle 1',
      );
      expect(evaluateLoopPrompt(state, 3)).toBe(
        'Cinematic robot angle 3',
      );
    });

    it('respects loopStart offset', () => {
      const state: CanvasLoopState = {
        count: 10,
        mode: 'serial',
        enableImage: false,
        enablePrompt: true,
        batchSize: 1,
        variablePrompt: 'Scene [计数]',
        loopStart: 100,
      };

      expect(evaluateLoopPrompt(state, 1)).toBe('Scene 100');
      expect(evaluateLoopPrompt(state, 2)).toBe('Scene 101');
    });

    it('evaluates round-robin upstream prompt items if provided', () => {
      const state: CanvasLoopState = {
        count: 4,
        mode: 'serial',
        enableImage: false,
        enablePrompt: true,
        batchSize: 1,
        variablePrompt: '',
        loopStart: 1,
      };
      const upstream = [
        'Close-up of cat [计数]',
        'Wide shot of dog [计数]',
      ];

      expect(evaluateLoopPrompt(state, 1, upstream)).toBe('Close-up of cat 1');
      expect(evaluateLoopPrompt(state, 2, upstream)).toBe('Wide shot of dog 2');
      expect(evaluateLoopPrompt(state, 3, upstream)).toBe('Close-up of cat 3');
      expect(evaluateLoopPrompt(state, 4, upstream)).toBe('Wide shot of dog 4');
    });
  });

  describe('splitTextIntoPromptItems', () => {
    it('splits numbered items', () => {
      const text = '1. First scene\n2. Second scene\n3. Third scene';
      expect(splitTextIntoPromptItems(text)).toEqual([
        'First scene',
        'Second scene',
        'Third scene',
      ]);
    });

    it('splits by newlines when unnumbered', () => {
      const text = 'Mountain landscape\nOcean sunset\nForest river';
      expect(splitTextIntoPromptItems(text)).toEqual([
        'Mountain landscape',
        'Ocean sunset',
        'Forest river',
      ]);
    });
  });

  describe('sliceLoopImageAssets', () => {
    const mockAssets = [
      { id: 'img-1', url: 'blob:1' },
      { id: 'img-2', url: 'blob:2' },
      { id: 'img-3', url: 'blob:3' },
      { id: 'img-4', url: 'blob:4' },
    ];

    it('slices single image per round sequentially (round is 1-based)', () => {
      expect(sliceLoopImageAssets(mockAssets, 1, 1, 1)).toEqual([mockAssets[0]]);
      expect(sliceLoopImageAssets(mockAssets, 1, 1, 2)).toEqual([mockAssets[1]]);
      expect(sliceLoopImageAssets(mockAssets, 1, 1, 3)).toEqual([mockAssets[2]]);
      expect(sliceLoopImageAssets(mockAssets, 1, 1, 4)).toEqual([mockAssets[3]]);
    });

    it('wraps around circularly when round exceeds asset count', () => {
      expect(sliceLoopImageAssets(mockAssets, 1, 1, 5)).toEqual([mockAssets[0]]);
      expect(sliceLoopImageAssets(mockAssets, 1, 1, 6)).toEqual([mockAssets[1]]);
    });

    it('respects batch size > 1', () => {
      expect(sliceLoopImageAssets(mockAssets, 1, 2, 1)).toEqual([
        mockAssets[0],
        mockAssets[1],
      ]);
      expect(sliceLoopImageAssets(mockAssets, 1, 2, 2)).toEqual([
        mockAssets[2],
        mockAssets[3],
      ]);
    });

    it('handles empty input gracefully', () => {
      expect(sliceLoopImageAssets([], 1, 1, 1)).toEqual([]);
    });
  });
});
