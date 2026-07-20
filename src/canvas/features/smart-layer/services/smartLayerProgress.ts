import type { SmartLayerProcessingStatus } from '../domain/smartLayerTypes';
import type { SmartLayerPipelineProgress } from './runSmartLayerPipeline';

export function smartLayerPhaseProgress(
  elapsedMs: number,
  startProgress: number,
  endProgress: number,
) {
  const range = Math.max(0, endProgress - startProgress);
  const elapsed = Math.max(0, elapsedMs);
  const eased = Math.min(0.94, 1 - Math.exp(-elapsed / 55_000));
  return Math.min(endProgress, startProgress + range * eased);
}

export function formatSmartLayerElapsed(elapsedMs: number) {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes
    ? `${minutes}分${seconds.toString().padStart(2, '0')}秒`
    : `${seconds}秒`;
}

export async function runSmartLayerProgressPhase<T>(input: {
  phase: SmartLayerProcessingStatus;
  startProgress: number;
  endProgress: number;
  message: string;
  task: () => Promise<T>;
  onProgress?: (progress: SmartLayerPipelineProgress) => void;
  intervalMs?: number;
}) {
  const startedAt = Date.now();
  const emit = () => {
    const elapsedMs = Date.now() - startedAt;
    const elapsedSuffix = elapsedMs >= 3_000
      ? ` · 已等待 ${formatSmartLayerElapsed(elapsedMs)}`
      : '';
    input.onProgress?.({
      phase: input.phase,
      progress: smartLayerPhaseProgress(elapsedMs, input.startProgress, input.endProgress),
      message: `${input.message}${elapsedSuffix}`,
    });
  };
  emit();
  const intervalId = globalThis.setInterval(emit, input.intervalMs ?? 1_500);
  try {
    return await input.task();
  } finally {
    globalThis.clearInterval(intervalId);
  }
}
