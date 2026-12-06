import type { CanvasLoopState } from '../../../types';

export function splitTextIntoPromptItems(text: string): string[] {
  const trimmed = String(text || '').trim();
  if (!trimmed) {
    return [];
  }
  // Try splitting by numbered lines (1. / 1、 / 1) / 1）)
  const numbered = trimmed.split(/\s*(?:^|\s)\d+\s*[.、)）．]\s+/).map((s) => s.trim()).filter(Boolean);
  if (numbered.length >= 2) {
    return numbered;
  }
  // Try splitting by newlines
  const lines = trimmed.split(/\r?\n+/).map((s) => s.trim()).filter(Boolean);
  if (lines.length >= 2) {
    return lines;
  }
  return [trimmed];
}

export function replaceLoopTokens(
  template: string,
  index: number,
  total: number,
  round: number,
  maxRounds: number,
): string {
  const safeText = String(template || '');
  return safeText
    .replaceAll('[计数]', String(index))
    .replaceAll('《计数》', String(index))
    .replaceAll('[总数]', String(total))
    .replaceAll('《总数》', String(total))
    .replaceAll('[进度]', `${round}/${maxRounds}`)
    .replaceAll('《进度》', `${round}/${maxRounds}`);
}

export function evaluateLoopPrompt(
  loopState: CanvasLoopState,
  round: number,
  upstreamPromptItems: string[] = [],
): string {
  const count = Math.max(1, Math.min(100, Number(loopState.count) || 1));
  const loopStart = Math.max(1, Number(loopState.loopStart) || 1);
  const batchSize = Math.max(1, Math.min(100, Number(loopState.batchSize) || 1));
  const index = loopStart + (round - 1) * batchSize;
  const total = loopStart + (count - 1) * batchSize;

  if (upstreamPromptItems.length > 0) {
    const item = upstreamPromptItems[(round - 1) % upstreamPromptItems.length];
    return replaceLoopTokens(item, index, total, round, count);
  }

  return replaceLoopTokens(loopState.variablePrompt || '', index, total, round, count);
}

export function sliceLoopImageAssets<T>(
  assets: T[],
  loopStart: number,
  batchSize: number,
  round: number,
): T[] {
  if (!assets.length) {
    return [];
  }
  const startBase = Math.max(1, Number(loopStart) || 1);
  const size = Math.max(1, Math.min(100, Number(batchSize) || 1));
  const currentIndex = startBase + (round - 1) * size;
  const startIndex = Math.max(0, currentIndex - 1);

  const result: T[] = [];
  for (let i = 0; i < size; i++) {
    result.push(assets[(startIndex + i) % assets.length]);
  }
  return result;
}
