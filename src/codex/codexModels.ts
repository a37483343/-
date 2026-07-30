export interface CodexModelOption {
  label: string;
  model: string;
}

export const CODEX_MODEL_OPTIONS: CodexModelOption[] = [
  { label: 'GPT-5.6 Sol', model: 'gpt-5.6-sol' },
  { label: 'GPT-5.6 Terra', model: 'gpt-5.6-terra' },
  { label: 'GPT-5.6 Luna', model: 'gpt-5.6-luna' },
  { label: 'GPT-5.5', model: 'gpt-5.5' },
  { label: 'GPT-5.4', model: 'gpt-5.4' },
  { label: 'GPT-5.4-Mini', model: 'gpt-5.4-mini' },
  { label: 'GPT-5.3-Codex', model: 'gpt-5.3-codex' },
  { label: 'GPT-5.2', model: 'gpt-5.2' },
];

export const DEFAULT_CODEX_MODEL = CODEX_MODEL_OPTIONS[0].model;

export function normalizeCodexModel(model?: string) {
  const cleanModel = String(model || '').trim();
  if (!cleanModel) return DEFAULT_CODEX_MODEL;
  if (cleanModel.toLowerCase() === 'gpt-5.6') return 'gpt-5.6-sol';
  const match = CODEX_MODEL_OPTIONS.find((option) => (
    option.model.toLowerCase() === cleanModel.toLowerCase() ||
    option.label.toLowerCase() === cleanModel.toLowerCase()
  ));
  return match?.model ?? cleanModel;
}

export function codexModelLabel(model?: string) {
  const normalized = normalizeCodexModel(model);
  return CODEX_MODEL_OPTIONS.find((option) => option.model === normalized)?.label ?? normalized;
}

export function codexModelSupportsFastMode(model?: string) {
  const normalized = normalizeCodexModel(model).toLowerCase();
  return normalized.startsWith('gpt-5.6-') || normalized === 'gpt-5.5' || normalized === 'gpt-5.4';
}
