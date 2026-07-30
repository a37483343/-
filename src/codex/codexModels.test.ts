import { describe, expect, it } from 'vitest';
import {
  CODEX_MODEL_OPTIONS,
  DEFAULT_CODEX_MODEL,
  codexModelSupportsFastMode,
  normalizeCodexModel,
} from './codexModels';

describe('codexModels', () => {
  it('defaults to GPT-5.6 Sol and exposes all GPT-5.6 variants first', () => {
    expect(DEFAULT_CODEX_MODEL).toBe('gpt-5.6-sol');
    expect(CODEX_MODEL_OPTIONS.slice(0, 3).map((option) => option.model)).toEqual([
      'gpt-5.6-sol',
      'gpt-5.6-terra',
      'gpt-5.6-luna',
    ]);
  });

  it('normalizes the GPT-5.6 alias without changing legacy or custom models', () => {
    expect(normalizeCodexModel('gpt-5.6')).toBe('gpt-5.6-sol');
    expect(normalizeCodexModel('GPT-5.5')).toBe('gpt-5.5');
    expect(normalizeCodexModel('custom-codex-model')).toBe('custom-codex-model');
  });

  it('enables fast mode for every GPT-5.6 variant', () => {
    expect(codexModelSupportsFastMode('gpt-5.6-sol')).toBe(true);
    expect(codexModelSupportsFastMode('gpt-5.6-terra')).toBe(true);
    expect(codexModelSupportsFastMode('gpt-5.6-luna')).toBe(true);
  });
});
