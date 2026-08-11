export const MANAGED_AI_POINTS_CHANGED_EVENT = 'canvas:managed-ai-points-changed';

export interface ManagedAiPointsChangedDetail {
  jobId?: string;
  chargedPoints?: number;
}

export function notifyManagedAiPointsChanged(detail: ManagedAiPointsChangedDetail = {}) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<ManagedAiPointsChangedDetail>(
    MANAGED_AI_POINTS_CHANGED_EVENT,
    { detail },
  ));
}

export function notifyManagedAiResponse(response: Response) {
  const jobId = response.headers.get('X-AI-Job-Id')?.trim();
  if (!jobId) return;
  const rawPoints = Number(response.headers.get('X-AI-Points-Charged'));
  notifyManagedAiPointsChanged({
    jobId,
    chargedPoints: Number.isFinite(rawPoints) && rawPoints > 0 ? Math.round(rawPoints) : 0,
  });
}
