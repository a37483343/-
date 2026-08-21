export class BusinessApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function businessRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData;
  const response = await fetch(path, {
    ...init,
    credentials: 'same-origin',
    headers: {
      ...(init.body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  });
  const payload = await response.json().catch(() => ({})) as { error?: string } & T;
  if (!response.ok) {
    throw new BusinessApiError(payload.error || '请求失败，请稍后重试。', response.status);
  }
  return payload;
}

export function postBusiness<T>(path: string, body: Record<string, unknown> = {}) {
  return businessRequest<T>(path, { method: 'POST', body: JSON.stringify(body) });
}

export function putBusiness<T>(path: string, body: Record<string, unknown>) {
  return businessRequest<T>(path, { method: 'PUT', body: JSON.stringify(body) });
}

export function patchBusiness<T>(path: string, body: Record<string, unknown>) {
  return businessRequest<T>(path, { method: 'PATCH', body: JSON.stringify(body) });
}

export function consumeBusinessAiPoints(referenceKey: string, taskType: string) {
  return postBusiness<{
    accepted: boolean;
    balance: number | null;
    chargedPoints: number;
  }>(
    '/api/usage/skill-tasks/consume',
    { referenceKey, taskType },
  );
}

export function quoteBusinessAiRun(
  referenceKey: string,
  items: Array<Record<string, unknown>>,
) {
  return postBusiness<{ run: import('./businessTypes').BusinessSkillRun }>(
    '/api/ai/quotes',
    { referenceKey, items },
  );
}

export function reserveBusinessAiRun(runId: string) {
  return postBusiness<{ run: import('./businessTypes').BusinessSkillRun }>(`/api/ai/skill-runs/${runId}/reserve`);
}

export function cancelBusinessAiRun(runId: string) {
  return postBusiness<{ run: import('./businessTypes').BusinessSkillRun }>(`/api/ai/skill-runs/${runId}/cancel`);
}
