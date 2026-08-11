import { useCallback, useEffect, useRef, useState } from 'react';
import { businessRequest } from '../../../features/business/businessApi';
import type { BusinessAccountSummary } from '../../../features/business/businessTypes';
import {
  MANAGED_AI_POINTS_CHANGED_EVENT,
  type ManagedAiPointsChangedDetail,
} from '../../../services/managedAiPoints';

export interface ComputeCreditSpendFeedback {
  id: string;
  credits: number;
  kind: 'managed-ai';
}

export function useComputeCreditWallet() {
  const [balance, setBalance] = useState<number | null>(null);
  const [lastSpend, setLastSpend] = useState<ComputeCreditSpendFeedback>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const refreshInFlightRef = useRef<Promise<void> | null>(null);
  const feedbackTimerRef = useRef<number | undefined>(undefined);

  const refreshBalance = useCallback(() => {
    if (refreshInFlightRef.current) return refreshInFlightRef.current;
    const request = businessRequest<BusinessAccountSummary>('/api/account/summary')
      .then((summary) => {
        setBalance(summary.aiPoints.wallet.balance);
        setError('');
      })
      .catch((requestError) => {
        setError(requestError instanceof Error ? requestError.message : 'AI 积分余额加载失败。');
      })
      .finally(() => {
        setLoading(false);
        refreshInFlightRef.current = null;
      });
    refreshInFlightRef.current = request;
    return request;
  }, []);

  useEffect(() => {
    void refreshBalance();
    const handleFocus = () => void refreshBalance();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') void refreshBalance();
    };
    const handlePointsChanged = (event: Event) => {
      const detail = (event as CustomEvent<ManagedAiPointsChangedDetail>).detail;
      if (detail?.jobId && detail.chargedPoints && detail.chargedPoints > 0) {
        window.clearTimeout(feedbackTimerRef.current);
        setLastSpend({ id: detail.jobId, credits: detail.chargedPoints, kind: 'managed-ai' });
        feedbackTimerRef.current = window.setTimeout(() => setLastSpend(undefined), 1800);
      }
      void refreshBalance();
    };
    const refreshTimer = window.setInterval(() => void refreshBalance(), 30_000);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener(MANAGED_AI_POINTS_CHANGED_EVENT, handlePointsChanged);
    return () => {
      window.clearInterval(refreshTimer);
      window.clearTimeout(feedbackTimerRef.current);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener(MANAGED_AI_POINTS_CHANGED_EVENT, handlePointsChanged);
    };
  }, [refreshBalance]);

  return {
    balance,
    lastSpend,
    loading,
    error,
    refreshBalance,
  };
}
