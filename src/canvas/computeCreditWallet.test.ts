import { describe, expect, it } from 'vitest';
import {
  DEFAULT_COMPUTE_CREDIT_BALANCE,
  createDefaultComputeCreditWallet,
  normalizeComputeCreditWallet,
  spendComputeCredits,
} from './computeCreditWallet';

const transaction = {
  id: 'assistant-1',
  kind: 'assistant' as const,
  credits: 8,
  label: 'AI 助手',
  createdAt: '2026-08-05T00:00:00.000Z',
};

describe('compute credit wallet', () => {
  it('does not grant a local fallback balance', () => {
    expect(createDefaultComputeCreditWallet().balance).toBe(DEFAULT_COMPUTE_CREDIT_BALANCE);
    expect(DEFAULT_COMPUTE_CREDIT_BALANCE).toBe(0);
  });

  it('deducts accepted usage and keeps an idempotent transaction record', () => {
    const first = spendComputeCredits(normalizeComputeCreditWallet({ balance: 99_999 }), transaction);
    expect(first.applied).toBe(true);
    expect(first.wallet.balance).toBe(99_991);

    const duplicate = spendComputeCredits(first.wallet, transaction);
    expect(duplicate.applied).toBe(false);
    expect(duplicate.wallet.balance).toBe(99_991);
  });

  it('does not apply a transaction when the balance is insufficient', () => {
    const result = spendComputeCredits(normalizeComputeCreditWallet({ balance: 3 }), transaction);
    expect(result.insufficient).toBe(true);
    expect(result.wallet.balance).toBe(3);
  });
});
