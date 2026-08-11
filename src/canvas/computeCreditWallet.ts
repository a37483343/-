export const COMPUTE_CREDIT_WALLET_STORAGE_KEY = 'canvas-compute-credit-wallet-v1';
/** @deprecated The commercial wallet is server-owned. Kept only to read legacy local data safely. */
export const DEFAULT_COMPUTE_CREDIT_BALANCE = 0;
export const IMAGE_SKILL_ASSISTANT_CREDIT_COST = 8;

export type ComputeCreditTransactionKind = 'assistant' | 'image-generation';

export interface ComputeCreditTransaction {
  id: string;
  kind: ComputeCreditTransactionKind;
  credits: number;
  label: string;
  createdAt: string;
}

export interface ComputeCreditWallet {
  version: 1;
  balance: number;
  updatedAt: string;
  transactions: ComputeCreditTransaction[];
}

export interface SpendComputeCreditsResult {
  wallet: ComputeCreditWallet;
  applied: boolean;
  insufficient: boolean;
}

const MAX_TRANSACTION_HISTORY = 200;

function normalizedBalance(value: unknown) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_COMPUTE_CREDIT_BALANCE;
  return Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, Math.round(numeric)));
}

function normalizeTransaction(value: unknown): ComputeCreditTransaction | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const record = value as Record<string, unknown>;
  const id = typeof record.id === 'string' ? record.id.trim() : '';
  const kind = record.kind === 'assistant' || record.kind === 'image-generation'
    ? record.kind
    : undefined;
  const rawCredits = Math.round(Number(record.credits) || 0);
  if (!id || !kind || rawCredits <= 0) return undefined;
  const credits = Math.max(1, rawCredits);
  return {
    id,
    kind,
    credits,
    label: typeof record.label === 'string' ? record.label.slice(0, 120) : '',
    createdAt: typeof record.createdAt === 'string' && record.createdAt
      ? record.createdAt
      : new Date(0).toISOString(),
  };
}

export function createDefaultComputeCreditWallet(now = new Date().toISOString()): ComputeCreditWallet {
  return {
    version: 1,
    balance: DEFAULT_COMPUTE_CREDIT_BALANCE,
    updatedAt: now,
    transactions: [],
  };
}

export function normalizeComputeCreditWallet(value: unknown): ComputeCreditWallet {
  if (typeof value === 'number') {
    return {
      ...createDefaultComputeCreditWallet(),
      balance: normalizedBalance(value),
    };
  }
  if (!value || typeof value !== 'object') return createDefaultComputeCreditWallet();
  const record = value as Record<string, unknown>;
  const transactions = Array.isArray(record.transactions)
    ? record.transactions.flatMap((item) => {
      const transaction = normalizeTransaction(item);
      return transaction ? [transaction] : [];
    }).slice(0, MAX_TRANSACTION_HISTORY)
    : [];
  return {
    version: 1,
    balance: normalizedBalance(record.balance),
    updatedAt: typeof record.updatedAt === 'string' && record.updatedAt
      ? record.updatedAt
      : new Date(0).toISOString(),
    transactions,
  };
}

export function spendComputeCredits(
  currentWallet: ComputeCreditWallet,
  transaction: ComputeCreditTransaction,
): SpendComputeCreditsResult {
  const wallet = normalizeComputeCreditWallet(currentWallet);
  if (wallet.transactions.some((item) => item.id === transaction.id)) {
    return { wallet, applied: false, insufficient: false };
  }
  const credits = Math.max(1, Math.round(Number(transaction.credits) || 0));
  if (wallet.balance < credits) {
    return { wallet, applied: false, insufficient: true };
  }
  return {
    applied: true,
    insufficient: false,
    wallet: {
      version: 1,
      balance: wallet.balance - credits,
      updatedAt: transaction.createdAt,
      transactions: [{ ...transaction, credits }, ...wallet.transactions].slice(0, MAX_TRANSACTION_HISTORY),
    },
  };
}
