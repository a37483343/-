import { useCallback, useEffect, useRef, useState } from 'react';
import {
  COMPUTE_CREDIT_WALLET_STORAGE_KEY,
  normalizeComputeCreditWallet,
  spendComputeCredits,
  type ComputeCreditTransactionKind,
  type ComputeCreditWallet,
} from '../../../canvas/computeCreditWallet';
import { readStorage, writeStorage } from '../../../utils/storage';

export interface ComputeCreditSpendFeedback {
  id: string;
  credits: number;
  kind: ComputeCreditTransactionKind;
}

interface ConsumeComputeCreditsOptions {
  id: string;
  kind: ComputeCreditTransactionKind;
  credits: number;
  label: string;
}

function readComputeCreditWallet() {
  return normalizeComputeCreditWallet(
    readStorage<unknown>(COMPUTE_CREDIT_WALLET_STORAGE_KEY, undefined),
  );
}

export function useComputeCreditWallet() {
  const [wallet, setWallet] = useState<ComputeCreditWallet>(readComputeCreditWallet);
  const walletRef = useRef(wallet);
  const feedbackTimerRef = useRef<number | undefined>(undefined);
  const [lastSpend, setLastSpend] = useState<ComputeCreditSpendFeedback>();

  const commitWallet = useCallback((nextWallet: ComputeCreditWallet) => {
    walletRef.current = nextWallet;
    setWallet(nextWallet);
    writeStorage(COMPUTE_CREDIT_WALLET_STORAGE_KEY, nextWallet);
  }, []);

  const consumeCredits = useCallback((options: ConsumeComputeCreditsOptions) => {
    const transaction = {
      ...options,
      createdAt: new Date().toISOString(),
    };
    const result = spendComputeCredits(walletRef.current, transaction);
    if (result.insufficient) {
      return { accepted: false, balance: result.wallet.balance };
    }
    if (!result.applied) {
      return { accepted: true, balance: result.wallet.balance };
    }

    commitWallet(result.wallet);
    window.clearTimeout(feedbackTimerRef.current);
    setLastSpend({
      id: transaction.id,
      credits: Math.max(1, Math.round(transaction.credits)),
      kind: transaction.kind,
    });
    feedbackTimerRef.current = window.setTimeout(() => setLastSpend(undefined), 1800);
    return { accepted: true, balance: result.wallet.balance };
  }, [commitWallet]);

  useEffect(() => {
    function handleStorage(event: StorageEvent) {
      if (event.key !== COMPUTE_CREDIT_WALLET_STORAGE_KEY || !event.newValue) return;
      try {
        const nextWallet = normalizeComputeCreditWallet(JSON.parse(event.newValue));
        walletRef.current = nextWallet;
        setWallet(nextWallet);
      } catch {
        // Ignore malformed values written by another tab.
      }
    }

    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  return {
    balance: wallet.balance,
    lastSpend,
    consumeCredits,
  };
}
