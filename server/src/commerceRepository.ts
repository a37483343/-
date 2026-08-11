import { createHash, randomUUID } from 'node:crypto';
import { BusinessRuleError } from './businessError.js';
import type { BusinessDatabase } from './database.js';

type UserRole = 'customer' | 'admin';
type AiCapability = 'text' | 'image' | 'video' | 'audio' | 'multimodal';

interface PaymentOrderRow {
  id: string;
  order_no: string;
  user_id: string;
  product_id: string;
  amount_cents: number;
  payment_status: 'pending' | 'paid' | 'cancelled' | 'refunded';
  fulfillment_status: 'pending' | 'success' | 'failed';
  provider_transaction_id: string | null;
  kind: 'membership' | 'compute';
  membership_days: number;
  granted_ai_points: number | null;
  granted_compute_credits: number;
  product_name: string;
}

interface AiModelRuntimeRow {
  id: string;
  provider_id: string;
  display_name: string;
  model_id: string;
  capability: AiCapability;
  endpoint_path: string;
  billing_unit: 'request' | 'image' | 'second' | 'token' | 'character';
  upstream_cost_micros: number;
  upstream_currency: string;
  retail_price_fen: number;
  points_cost: number;
  input_points_per_million: number;
  output_points_per_million: number;
  pricing_dimensions_json: string;
  model_enabled: number;
  provider_name: string;
  protocol: string;
  base_url: string;
  encrypted_api_key: string | null;
  provider_enabled: number;
  timeout_ms: number;
  max_concurrency: number;
}

interface ManagedUsage {
  inputTokens?: number;
  outputTokens?: number;
  units?: number;
}

function parsePricingDimensions(value: string | undefined) {
  try {
    const parsed = JSON.parse(value || '{}');
    return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function pointsForModel(
  model: Pick<AiModelRuntimeRow, 'billing_unit' | 'points_cost' | 'input_points_per_million' | 'output_points_per_million' | 'pricing_dimensions_json'>,
  units: number,
  usage: ManagedUsage = {},
) {
  const dimensions = parsePricingDimensions(model.pricing_dimensions_json);
  const unitSize = Math.max(1, Number(dimensions.unitSize ?? dimensions.unit_size ?? 1) || 1);
  const cleanUnits = Math.max(1, Math.ceil(Number.isFinite(units) ? units : 1));
  if (model.billing_unit === 'token' && (model.input_points_per_million > 0 || model.output_points_per_million > 0)) {
    const inputTokens = Math.max(0, Math.ceil(Number(usage.inputTokens ?? dimensions.estimatedInputTokens ?? 0)));
    const outputTokens = Math.max(0, Math.ceil(Number(usage.outputTokens ?? dimensions.estimatedOutputTokens ?? 0)));
    return Math.max(1, Math.ceil(
      inputTokens * model.input_points_per_million / 1_000_000
      + outputTokens * model.output_points_per_million / 1_000_000,
    ));
  }
  return Math.max(0, Math.ceil(cleanUnits / unitSize) * model.points_cost);
}

function nowIso() {
  return new Date().toISOString();
}

function addDays(timestamp: number, days: number) {
  return new Date(timestamp + days * 24 * 60 * 60 * 1000).toISOString();
}

function audit(
  database: BusinessDatabase,
  actorUserId: string | null,
  action: string,
  targetType: string,
  targetId: string,
  metadata: Record<string, unknown> = {},
) {
  database.prepare(`
    INSERT INTO audit_logs (id, actor_user_id, action, target_type, target_id, metadata_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(randomUUID(), actorUserId, action, targetType, targetId, JSON.stringify(metadata), nowIso());
}

function ensureWallet(database: BusinessDatabase, userId: string, timestamp = nowIso()) {
  database.prepare(`
    INSERT OR IGNORE INTO wallets (user_id, balance, updated_at) VALUES (?, 0, ?)
  `).run(userId, timestamp);
}

function ensureLegacyLot(database: BusinessDatabase, userId: string, timestamp = nowIso()) {
  ensureWallet(database, userId, timestamp);
  const wallet = database.prepare('SELECT balance FROM wallets WHERE user_id = ?')
    .get(userId) as { balance: number };
  const lotCount = database.prepare('SELECT COUNT(*) AS count FROM wallet_lots WHERE user_id = ?')
    .get(userId) as { count: number };
  if (wallet.balance <= 0 || lotCount.count > 0) return;
  database.prepare(`
    INSERT INTO wallet_lots (
      id, user_id, source_kind, initial_amount, remaining_amount, expires_at,
      order_id, reference_key, note, created_at, updated_at
    ) VALUES (?, ?, 'migration', ?, ?, NULL, NULL, ?, ?, ?, ?)
  `).run(
    randomUUID(),
    userId,
    wallet.balance,
    wallet.balance,
    `migration:${userId}:legacy-wallet`,
    '旧版创作算力迁移为统一 AI 积分',
    timestamp,
    timestamp,
  );
}

function expireWalletLots(database: BusinessDatabase, userId: string, timestamp = nowIso()) {
  ensureLegacyLot(database, userId, timestamp);
  const expired = database.prepare(`
    SELECT id, remaining_amount FROM wallet_lots
    WHERE user_id = ? AND remaining_amount > 0 AND expires_at IS NOT NULL AND expires_at <= ?
  `).all(userId, timestamp) as unknown as Array<{ id: string; remaining_amount: number }>;
  const amount = expired.reduce((sum, item) => sum + item.remaining_amount, 0);
  if (!amount) return 0;
  for (const lot of expired) {
    database.prepare(`
      UPDATE wallet_lots SET remaining_amount = 0, updated_at = ? WHERE id = ?
    `).run(timestamp, lot.id);
  }
  const wallet = database.prepare('SELECT balance FROM wallets WHERE user_id = ?')
    .get(userId) as { balance: number };
  const nextBalance = Math.max(0, wallet.balance - amount);
  database.prepare('UPDATE wallets SET balance = ?, updated_at = ? WHERE user_id = ?')
    .run(nextBalance, timestamp, userId);
  database.prepare(`
    INSERT INTO wallet_transactions (
      id, user_id, kind, amount, balance_after, reference_key, note, created_at
    ) VALUES (?, ?, 'adjustment', ?, ?, ?, ?, ?)
  `).run(
    randomUUID(),
    userId,
    -amount,
    nextBalance,
    `expiry:${userId}:${timestamp}`,
    '会员周期赠送积分到期',
    timestamp,
  );
  return amount;
}

function grantPoints(
  database: BusinessDatabase,
  options: {
    userId: string;
    amount: number;
    transactionKind: 'topup' | 'trial' | 'adjustment' | 'refund';
    sourceKind: 'membership' | 'topup' | 'adjustment' | 'refund';
    referenceKey: string;
    note: string;
    orderId?: string;
    expiresAt?: string | null;
  },
) {
  if (!Number.isInteger(options.amount) || options.amount <= 0) return;
  const timestamp = nowIso();
  ensureLegacyLot(database, options.userId, timestamp);
  const wallet = database.prepare('SELECT balance FROM wallets WHERE user_id = ?')
    .get(options.userId) as { balance: number };
  const nextBalance = wallet.balance + options.amount;
  database.prepare('UPDATE wallets SET balance = ?, updated_at = ? WHERE user_id = ?')
    .run(nextBalance, timestamp, options.userId);
  database.prepare(`
    INSERT INTO wallet_lots (
      id, user_id, source_kind, initial_amount, remaining_amount, expires_at,
      order_id, reference_key, note, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    randomUUID(),
    options.userId,
    options.sourceKind,
    options.amount,
    options.amount,
    options.expiresAt ?? null,
    options.orderId ?? null,
    `${options.referenceKey}:lot`,
    options.note,
    timestamp,
    timestamp,
  );
  database.prepare(`
    INSERT INTO wallet_transactions (
      id, user_id, kind, amount, balance_after, order_id, reference_key, note, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    randomUUID(),
    options.userId,
    options.transactionKind,
    options.amount,
    nextBalance,
    options.orderId ?? null,
    options.referenceKey,
    options.note,
    timestamp,
  );
}

function deductPoints(
  database: BusinessDatabase,
  options: {
    userId: string;
    amount: number;
    transactionKind: 'reserve' | 'adjustment';
    referenceKey: string;
    note: string;
    jobId?: string;
  },
) {
  if (!Number.isInteger(options.amount) || options.amount <= 0) {
    throw new BusinessRuleError('积分扣减数量必须是正整数。');
  }
  const timestamp = nowIso();
  expireWalletLots(database, options.userId, timestamp);
  const wallet = database.prepare('SELECT balance FROM wallets WHERE user_id = ?')
    .get(options.userId) as { balance: number };
  if (wallet.balance < options.amount) throw new BusinessRuleError('AI 积分不足，请先充值。');
  const lots = database.prepare(`
    SELECT id, remaining_amount FROM wallet_lots
    WHERE user_id = ? AND remaining_amount > 0
    ORDER BY CASE WHEN expires_at IS NULL THEN 1 ELSE 0 END, expires_at, created_at
  `).all(options.userId) as unknown as Array<{ id: string; remaining_amount: number }>;
  let remaining = options.amount;
  for (const lot of lots) {
    if (!remaining) break;
    const used = Math.min(remaining, lot.remaining_amount);
    database.prepare(`
      UPDATE wallet_lots SET remaining_amount = remaining_amount - ?, updated_at = ? WHERE id = ?
    `).run(used, timestamp, lot.id);
    if (options.jobId) {
      database.prepare(`
        INSERT INTO wallet_reservation_allocations (job_id, lot_id, amount) VALUES (?, ?, ?)
      `).run(options.jobId, lot.id, used);
    }
    remaining -= used;
  }
  if (remaining) throw new BusinessRuleError('积分批次余额异常，请联系管理员。');
  const nextBalance = wallet.balance - options.amount;
  database.prepare('UPDATE wallets SET balance = ?, updated_at = ? WHERE user_id = ?')
    .run(nextBalance, timestamp, options.userId);
  database.prepare(`
    INSERT INTO wallet_transactions (
      id, user_id, kind, amount, balance_after, generation_job_id,
      reference_key, note, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    randomUUID(),
    options.userId,
    options.transactionKind,
    -options.amount,
    nextBalance,
    options.jobId ?? null,
    options.referenceKey,
    options.note,
    timestamp,
  );
  return nextBalance;
}

function restoreReservedAmount(database: BusinessDatabase, jobId: string, amount: number, note: string, referenceSuffix = 'refund') {
  const job = database.prepare(`
    SELECT user_id, reserved_points FROM ai_jobs WHERE id = ?
  `).get(jobId) as { user_id: string; reserved_points: number };
  const requestedAmount = Math.max(0, Math.min(amount, job.reserved_points));
  if (!requestedAmount) return 0;
  const allocations = database.prepare(`
    SELECT lot_id, amount FROM wallet_reservation_allocations WHERE job_id = ?
  `).all(jobId) as unknown as Array<{ lot_id: string; amount: number }>;
  const timestamp = nowIso();
  let remaining = requestedAmount;
  for (const allocation of allocations) {
    if (!remaining) break;
    const refund = Math.min(remaining, allocation.amount);
    database.prepare(`
      UPDATE wallet_lots SET remaining_amount = remaining_amount + ?, updated_at = ? WHERE id = ?
    `).run(refund, timestamp, allocation.lot_id);
    if (refund === allocation.amount) {
      database.prepare('DELETE FROM wallet_reservation_allocations WHERE job_id = ? AND lot_id = ?')
        .run(jobId, allocation.lot_id);
    } else {
      database.prepare('UPDATE wallet_reservation_allocations SET amount = amount - ? WHERE job_id = ? AND lot_id = ?')
        .run(refund, jobId, allocation.lot_id);
    }
    remaining -= refund;
  }
  const wallet = database.prepare('SELECT balance FROM wallets WHERE user_id = ?')
    .get(job.user_id) as { balance: number };
  const refunded = requestedAmount - remaining;
  const nextBalance = wallet.balance + refunded;
  database.prepare('UPDATE wallets SET balance = ?, updated_at = ? WHERE user_id = ?')
    .run(nextBalance, timestamp, job.user_id);
  database.prepare(`
    INSERT INTO wallet_transactions (
      id, user_id, kind, amount, balance_after, generation_job_id,
      reference_key, note, created_at
    ) VALUES (?, ?, 'refund', ?, ?, ?, ?, ?, ?)
  `).run(
    randomUUID(),
    job.user_id,
    refunded,
    nextBalance,
    jobId,
    `ai-job:${jobId}:${referenceSuffix}`,
    note,
    timestamp,
  );
  return refunded;
}

function restoreReservedPoints(database: BusinessDatabase, jobId: string, note: string) {
  const job = database.prepare('SELECT reserved_points FROM ai_jobs WHERE id = ?')
    .get(jobId) as { reserved_points: number } | undefined;
  return job ? restoreReservedAmount(database, jobId, job.reserved_points, note) : 0;
}

function providerUrlIsAllowed(value: string) {
  try {
    const url = new URL(value);
    const local = url.hostname === '127.0.0.1' || url.hostname === 'localhost';
    return url.username === '' && url.password === '' && url.search === '' && url.hash === ''
      && (url.protocol === 'https:' || (url.protocol === 'http:' && local));
  } catch {
    return false;
  }
}

export class CommerceRepository {
  constructor(private readonly database: BusinessDatabase) {}

  ensureLegacyProvider(baseUrl: string) {
    if (!baseUrl) return;
    this.database.prepare(`
      UPDATE ai_providers SET base_url = ?, enabled = 1, updated_at = ?
      WHERE id = 'platform-managed' AND base_url = ''
    `).run(baseUrl, nowIso());
  }

  pointAccount(userId: string) {
    expireWalletLots(this.database, userId);
    const wallet = this.database.prepare('SELECT * FROM wallets WHERE user_id = ?').get(userId);
    const lots = this.database.prepare(`
      SELECT source_kind, SUM(remaining_amount) AS balance,
             MIN(CASE WHEN remaining_amount > 0 THEN expires_at END) AS nearest_expiry
      FROM wallet_lots WHERE user_id = ? GROUP BY source_kind
    `).all(userId);
    const transactions = this.database.prepare(`
      SELECT * FROM wallet_transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 100
    `).all(userId);
    const jobs = this.database.prepare(`
      SELECT j.*, m.display_name, m.capability FROM ai_jobs j
      JOIN ai_models m ON m.id = j.model_id
      WHERE j.user_id = ? ORDER BY j.created_at DESC LIMIT 30
    `).all(userId);
    const settings = this.database.prepare(`
      SELECT points_per_cny FROM ai_platform_settings WHERE id = 'global'
    `).get();
    return { wallet, lots, transactions, jobs, settings };
  }

  fulfillOrderPayment(options: {
    orderId: string;
    actorUserId: string | null;
    channel: string;
    providerTransactionId: string;
    paidAmountCents: number;
    currency?: string;
    note?: string;
    paidAt?: string;
  }) {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const order = this.database.prepare(`
        SELECT o.*, p.kind, p.membership_days, p.granted_ai_points,
               p.granted_compute_credits, p.name AS product_name
        FROM orders o JOIN products p ON p.id = o.product_id WHERE o.id = ?
      `).get(options.orderId) as PaymentOrderRow | undefined;
      if (!order) throw new BusinessRuleError('订单不存在。');
      if (order.payment_status === 'cancelled' || order.payment_status === 'refunded') {
        throw new BusinessRuleError('已取消或已退款的订单不能确认到账。');
      }
      if (order.amount_cents !== options.paidAmountCents) throw new BusinessRuleError('支付金额与订单金额不一致。');
      if ((options.currency ?? 'CNY') !== 'CNY') throw new BusinessRuleError('订单支付币种必须为 CNY。');

      const existingPayment = this.database.prepare(`
        SELECT order_id FROM payment_transactions WHERE provider_transaction_id = ?
      `).get(options.providerTransactionId) as { order_id: string } | undefined;
      if (existingPayment && existingPayment.order_id !== order.id) {
        throw new BusinessRuleError('支付交易号已经绑定到其他订单。');
      }
      if (order.payment_status === 'paid' && order.fulfillment_status === 'success') {
        if (order.provider_transaction_id && order.provider_transaction_id !== options.providerTransactionId) {
          throw new BusinessRuleError('订单已由另一笔支付完成，请人工核对重复付款并退款。');
        }
        this.database.exec('COMMIT');
        return this.orderResult(order.id);
      }
      if (order.kind === 'membership' && order.membership_days === 0) {
        const existingPermanentAccess = this.database.prepare(`
          SELECT source_order_id FROM user_entitlements
          WHERE user_id = ? AND operations_access = 1 AND expires_at IS NULL
        `).get(order.user_id) as { source_order_id: string | null } | undefined;
        if (existingPermanentAccess && existingPermanentAccess.source_order_id !== order.id) {
          throw new BusinessRuleError('该用户已经开通永久版，本次重复付款需要人工退款。');
        }
      }

      const timestamp = nowIso();
      const paidAt = options.paidAt && Number.isFinite(Date.parse(options.paidAt))
        ? new Date(options.paidAt).toISOString()
        : timestamp;
      let membershipExpiresAt: string | null = null;
      let lifetimeAccess = false;
      if (order.kind === 'membership') {
        lifetimeAccess = order.membership_days === 0;
        if (!lifetimeAccess) {
          const existing = this.database.prepare(`
            SELECT starts_at, expires_at, skill_task_balance FROM subscriptions WHERE user_id = ?
          `).get(order.user_id) as {
            starts_at: string;
            expires_at: string;
            skill_task_balance: number;
          } | undefined;
          const currentExpiry = existing ? Date.parse(existing.expires_at) : 0;
          const base = Math.max(Date.now(), Number.isFinite(currentExpiry) ? currentExpiry : 0);
          const startsAt = existing && currentExpiry > Date.now() ? existing.starts_at : timestamp;
          membershipExpiresAt = addDays(base, order.membership_days);
          this.database.prepare(`
            INSERT INTO subscriptions (user_id, plan_id, starts_at, expires_at, skill_task_balance, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
              plan_id = excluded.plan_id,
              starts_at = excluded.starts_at,
              expires_at = excluded.expires_at,
              updated_at = excluded.updated_at
          `).run(
            order.user_id,
            order.product_id,
            startsAt,
            membershipExpiresAt,
            existing?.skill_task_balance ?? 0,
            timestamp,
          );
        }
        this.database.prepare(`
          INSERT INTO user_entitlements (
            user_id, operations_access, source_order_id, expires_at, updated_at
          ) VALUES (?, 1, ?, ?, ?)
          ON CONFLICT(user_id) DO UPDATE SET
            operations_access = 1,
            source_order_id = excluded.source_order_id,
            expires_at = excluded.expires_at,
            updated_at = excluded.updated_at
        `).run(order.user_id, order.id, membershipExpiresAt, timestamp);
      }

      const grantedPoints = order.granted_ai_points ?? order.granted_compute_credits;
      if (grantedPoints > 0) {
        grantPoints(this.database, {
          userId: order.user_id,
          amount: grantedPoints,
          transactionKind: 'topup',
          sourceKind: order.kind === 'membership' ? 'membership' : 'topup',
          referenceKey: `order:${order.id}:ai-points`,
          note: `${order.product_name} 到账`,
          orderId: order.id,
          expiresAt: order.kind === 'membership' && !lifetimeAccess ? membershipExpiresAt : null,
        });
      }

      this.database.prepare(`
        INSERT INTO payment_transactions (
          id, order_id, channel, provider_transaction_id, amount_cents,
          currency, status, paid_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'CNY', 'paid', ?, ?, ?)
      `).run(
        randomUUID(),
        order.id,
        options.channel,
        options.providerTransactionId,
        options.paidAmountCents,
        paidAt,
        timestamp,
        timestamp,
      );
      this.database.prepare(`
        UPDATE orders SET payment_status = 'paid', fulfillment_status = 'success',
          admin_note = ?, confirmed_by = ?, payment_channel = ?, provider_transaction_id = ?,
          paid_at = COALESCE(paid_at, ?), fulfilled_at = ?, updated_at = ? WHERE id = ?
      `).run(
        (options.note ?? '').slice(0, 240),
        options.actorUserId,
        options.channel,
        options.providerTransactionId,
        paidAt,
        timestamp,
        timestamp,
        order.id,
      );
      audit(this.database, options.actorUserId, 'order.fulfilled', 'order', order.id, {
        orderNo: order.order_no,
        channel: options.channel,
        providerTransactionId: options.providerTransactionId,
        grantedPoints,
        membershipExpiresAt,
        lifetimeAccess,
      });
      this.database.prepare(`
        INSERT INTO notifications (id, user_id, type, title, message, created_at)
        VALUES (?, ?, 'order.paid', ?, ?, ?)
      `).run(
        randomUUID(),
        order.user_id,
        '订单已到账',
        order.kind === 'membership' && lifetimeAccess
          ? `${order.product_name} 已完成支付，永久权益和 ${grantedPoints} AI 积分已到账，积分永久有效。`
          : `${order.product_name} 已完成支付，权益与积分已自动到账。`,
        timestamp,
      );
      this.database.exec('COMMIT');
      return this.orderResult(order.id);
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  private orderResult(orderId: string) {
    return this.database.prepare(`
      SELECT o.*, p.name AS product_name, p.kind AS product_kind
      FROM orders o JOIN products p ON p.id = o.product_id WHERE o.id = ?
    `).get(orderId);
  }

  beginRefund(orderId: string, adminId: string, reason = '') {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const order = this.database.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId) as {
        id: string; order_no: string; amount_cents: number; payment_status: string; provider_transaction_id: string | null;
      } | undefined;
      if (!order) throw new BusinessRuleError('订单不存在。');
      if (order.payment_status !== 'paid' || !order.provider_transaction_id) throw new BusinessRuleError('只有已支付订单可以退款。');
      const pointUsage = this.database.prepare(`
        SELECT COALESCE(SUM(initial_amount - remaining_amount), 0) AS consumed
        FROM wallet_lots WHERE order_id = ?
      `).get(orderId) as { consumed: number };
      if (pointUsage.consumed > 0) {
        throw new BusinessRuleError(`该订单赠送的积分已使用 ${pointUsage.consumed}，不能自动全额退款，请先人工核算。`);
      }
      const existing = this.database.prepare('SELECT * FROM refunds WHERE order_id = ?').get(orderId) as Record<string, unknown> | undefined;
      if (existing) {
        this.database.exec('COMMIT');
        return existing;
      }
      const timestamp = nowIso();
      const refundNo = `RF-${timestamp.slice(0, 10).replaceAll('-', '')}-${randomUUID().slice(0, 10).toUpperCase()}`;
      this.database.prepare(`
        INSERT INTO refunds (id, order_id, out_refund_no, amount_cents, reason, status, requested_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?)
      `).run(randomUUID(), order.id, refundNo, order.amount_cents, reason.slice(0, 160), adminId, timestamp, timestamp);
      audit(this.database, adminId, 'refund.created', 'order', order.id, { refundNo, amountCents: order.amount_cents });
      const result = this.database.prepare('SELECT * FROM refunds WHERE out_refund_no = ?').get(refundNo);
      this.database.exec('COMMIT');
      return result;
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  updateRefundState(refundNo: string, status: 'processing' | 'succeeded' | 'failed' | 'closed', patch: { providerRefundId?: string; error?: string } = {}, actorUserId: string | null = null) {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const refund = this.database.prepare('SELECT * FROM refunds WHERE out_refund_no = ?').get(refundNo) as {
        id: string; order_id: string; amount_cents: number; status: string; user_id?: string;
      } | undefined;
      if (!refund) throw new BusinessRuleError('退款单不存在。');
      if (refund.status === 'succeeded' && status === 'succeeded') {
        const result = this.database.prepare('SELECT * FROM refunds WHERE out_refund_no = ?').get(refundNo);
        this.database.exec('COMMIT');
        return result;
      }
      const timestamp = nowIso();
      this.database.prepare(`
        UPDATE refunds SET status = ?, provider_refund_id = COALESCE(?, provider_refund_id),
          error = ?, updated_at = ?, completed_at = CASE WHEN ? = 'succeeded' THEN ? ELSE completed_at END
        WHERE out_refund_no = ?
      `).run(status, patch.providerRefundId ?? null, patch.error?.slice(0, 500) ?? null, timestamp, status, timestamp, refundNo);
      if (status === 'succeeded') {
        const order = this.database.prepare('SELECT user_id FROM orders WHERE id = ?').get(refund.order_id) as { user_id: string };
        const lots = this.database.prepare('SELECT id, remaining_amount FROM wallet_lots WHERE order_id = ? AND remaining_amount > 0')
          .all(refund.order_id) as unknown as Array<{ id: string; remaining_amount: number }>;
        const revoke = lots.reduce((sum, lot) => sum + lot.remaining_amount, 0);
        for (const lot of lots) this.database.prepare('UPDATE wallet_lots SET remaining_amount = 0, updated_at = ? WHERE id = ?').run(timestamp, lot.id);
        if (revoke > 0) {
          const wallet = this.database.prepare('SELECT balance FROM wallets WHERE user_id = ?').get(order.user_id) as { balance: number };
          const next = Math.max(0, wallet.balance - revoke);
          this.database.prepare('UPDATE wallets SET balance = ?, updated_at = ? WHERE user_id = ?').run(next, timestamp, order.user_id);
          this.database.prepare(`
            INSERT INTO wallet_transactions (id, user_id, kind, amount, balance_after, order_id, reference_key, note, created_at)
            VALUES (?, ?, 'adjustment', ?, ?, ?, ?, ?, ?)
          `).run(randomUUID(), order.user_id, -revoke, next, refund.order_id, `refund:${refundNo}:wallet`, '退款扣回未使用积分', timestamp);
        }
        this.database.prepare(`UPDATE user_entitlements SET operations_access = 0, expires_at = ?, updated_at = ? WHERE source_order_id = ?`)
          .run(timestamp, timestamp, refund.order_id);
        this.database.prepare(`UPDATE orders SET payment_status = 'refunded', fulfillment_status = 'failed', refunded_at = ?, updated_at = ? WHERE id = ?`)
          .run(timestamp, timestamp, refund.order_id);
        this.database.prepare(`
          INSERT OR IGNORE INTO payment_transactions (
            id, order_id, channel, provider_transaction_id, amount_cents, currency,
            status, created_at, updated_at
          ) VALUES (?, ?, 'wechat-refund', ?, ?, 'CNY', 'refunded', ?, ?)
        `).run(randomUUID(), refund.order_id, patch.providerRefundId || refundNo, refund.amount_cents, timestamp, timestamp);
        this.database.prepare(`
          INSERT INTO notifications (id, user_id, type, title, message, created_at)
          VALUES (?, ?, 'order.refunded', '订单已退款', '订单退款已完成，未使用积分已扣回。', ?)
        `).run(randomUUID(), order.user_id, timestamp);
      }
      audit(this.database, actorUserId, `refund.${status}`, 'refund', refundNo, patch);
      const result = this.database.prepare('SELECT * FROM refunds WHERE out_refund_no = ?').get(refundNo);
      this.database.exec('COMMIT');
      return result;
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  refundByOrder(orderId: string) {
    return this.database.prepare('SELECT * FROM refunds WHERE order_id = ?').get(orderId);
  }

  cancelPendingOrderByGateway(orderId: string) {
    const result = this.database.prepare(`UPDATE orders SET payment_status = 'cancelled', admin_note = ?, updated_at = ? WHERE id = ? AND payment_status = 'pending'`)
      .run('微信支付订单已关闭。', nowIso(), orderId);
    return result.changes > 0;
  }

  simulatePaidOrder(orderId: string, adminId: string) {
    const order = this.database.prepare('SELECT amount_cents FROM orders WHERE id = ?')
      .get(orderId) as { amount_cents: number } | undefined;
    if (!order) throw new BusinessRuleError('订单不存在。');
    const eventId = `mock:${orderId}`;
    const payloadHash = createHash('sha256').update(eventId).digest('hex');
    this.database.prepare(`
      INSERT OR IGNORE INTO payment_webhook_events (
        id, channel, event_id, payload_hash, status, created_at
      ) VALUES (?, 'mock', ?, ?, 'received', ?)
    `).run(randomUUID(), eventId, payloadHash, nowIso());
    const result = this.fulfillOrderPayment({
      orderId,
      actorUserId: adminId,
      channel: 'mock',
      providerTransactionId: eventId,
      paidAmountCents: order.amount_cents,
      note: '模拟支付回调自动到账',
    });
    this.database.prepare(`
      UPDATE payment_webhook_events SET status = 'processed', processed_at = ?
      WHERE channel = 'mock' AND event_id = ?
    `).run(nowIso(), eventId);
    return result;
  }

  confirmManualOrder(orderId: string, adminId: string, note = '') {
    const order = this.database.prepare('SELECT amount_cents FROM orders WHERE id = ?')
      .get(orderId) as { amount_cents: number } | undefined;
    if (!order) throw new BusinessRuleError('订单不存在。');
    return this.fulfillOrderPayment({
      orderId,
      actorUserId: adminId,
      channel: 'manual',
      providerTransactionId: `manual:${orderId}`,
      paidAmountCents: order.amount_cents,
      note,
    });
  }

  checkoutOrder(userId: string, orderId: string) {
    const order = this.database.prepare(`
      SELECT o.id, o.order_no, o.user_id, o.amount_cents, o.payment_status,
             o.created_at, o.payment_expires_at, p.name AS product_name
      FROM orders o JOIN products p ON p.id = o.product_id
      WHERE o.id = ? AND o.user_id = ?
    `).get(orderId, userId) as {
      id: string;
      order_no: string;
      user_id: string;
      amount_cents: number;
      payment_status: string;
      created_at: string;
      payment_expires_at: string | null;
      product_name: string;
    } | undefined;
    if (order?.payment_expires_at && Date.parse(order.payment_expires_at) <= Date.now()) {
      this.cancelPendingOrderByGateway(order.id);
      throw new BusinessRuleError('订单已超过支付有效期，请重新下单。');
    }
    if (!order) throw new BusinessRuleError('订单不存在。');
    if (order.payment_status !== 'pending') throw new BusinessRuleError('只有待支付订单可以发起付款。');
    return order;
  }

  processVerifiedPaymentEvent(options: {
    channel: string;
    eventId: string;
    payloadHash: string;
    orderNo: string;
    providerTransactionId: string;
    amountCents: number;
    currency: string;
    paidAt: string;
  }) {
    const order = this.database.prepare(`SELECT id FROM orders WHERE order_no = ?`)
      .get(options.orderNo) as { id: string } | undefined;
    if (!order) throw new BusinessRuleError('支付回调对应的本站订单不存在。');
    this.database.prepare(`
      INSERT OR IGNORE INTO payment_webhook_events (
        id, channel, event_id, payload_hash, status, created_at
      ) VALUES (?, ?, ?, ?, 'received', ?)
    `).run(randomUUID(), options.channel, options.eventId, options.payloadHash, nowIso());
    try {
      const result = this.fulfillOrderPayment({
        orderId: order.id,
        actorUserId: null,
        channel: options.channel,
        providerTransactionId: options.providerTransactionId,
        paidAmountCents: options.amountCents,
        currency: options.currency,
        note: `${options.channel} 支付回调自动到账`,
        paidAt: options.paidAt,
      });
      this.database.prepare(`
        UPDATE payment_webhook_events SET status = 'processed', error = NULL, processed_at = ?
        WHERE channel = ? AND event_id = ?
      `).run(nowIso(), options.channel, options.eventId);
      return result;
    } catch (error) {
      this.database.prepare(`
        UPDATE payment_webhook_events SET status = 'failed', error = ?, processed_at = ?
        WHERE channel = ? AND event_id = ?
      `).run(
        error instanceof Error ? error.message.slice(0, 1000) : '支付事件处理失败。',
        nowIso(),
        options.channel,
        options.eventId,
      );
      throw error;
    }
  }

  adjustPoints(userId: string, amount: number, reason: string, adminId: string) {
    if (!Number.isInteger(amount) || amount === 0) throw new BusinessRuleError('调整积分必须是非零整数。');
    if (reason.trim().length < 2) throw new BusinessRuleError('请填写调账原因。');
    this.database.exec('BEGIN IMMEDIATE');
    try {
      if (amount > 0) {
        grantPoints(this.database, {
          userId,
          amount,
          transactionKind: 'adjustment',
          sourceKind: 'adjustment',
          referenceKey: `adjustment:${randomUUID()}`,
          note: reason.trim().slice(0, 240),
        });
      } else {
        deductPoints(this.database, {
          userId,
          amount: Math.abs(amount),
          transactionKind: 'adjustment',
          referenceKey: `adjustment:${randomUUID()}`,
          note: reason.trim().slice(0, 240),
        });
      }
      audit(this.database, adminId, 'ai-points.adjusted', 'user', userId, { amount, reason });
      this.database.exec('COMMIT');
      return this.pointAccount(userId);
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  consumeOperationsTask(userId: string, taskType: string, referenceKey: string) {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const scopedReferenceKey = `user:${userId}:${referenceKey}`;
      const existing = this.database.prepare(`
        SELECT charged_points FROM ai_jobs
        WHERE user_id = ? AND reference_key IN (?, ?)
      `).get(userId, scopedReferenceKey, referenceKey) as { charged_points: number } | undefined;
      if (existing) {
        const wallet = this.database.prepare('SELECT balance FROM wallets WHERE user_id = ?')
          .get(userId) as { balance: number };
        this.database.exec('COMMIT');
        return { accepted: true, balance: wallet.balance, chargedPoints: existing.charged_points, idempotent: true };
      }
      const user = this.database.prepare('SELECT role FROM users WHERE id = ?')
        .get(userId) as { role: UserRole } | undefined;
      if (user?.role === 'admin') {
        this.database.exec('COMMIT');
        return { accepted: true, balance: null, chargedPoints: 0, unlimited: true };
      }
      this.requireActiveOperationsAccess(userId);
      const settings = this.database.prepare(`
        SELECT enabled, text_enabled FROM ai_platform_settings WHERE id = 'global'
      `).get() as { enabled: number; text_enabled: number };
      if (!settings.enabled || !settings.text_enabled) throw new BusinessRuleError('平台语言模型服务当前已关闭。');
      const model = this.database.prepare(`
        SELECT * FROM ai_models WHERE id = 'model-platform-text'
      `).get() as { id: string; points_cost: number; retail_price_fen: number; upstream_cost_micros: number };
      const jobId = randomUUID();
      const points = Math.max(1, model.points_cost);
      const timestamp = nowIso();
      this.database.prepare(`
        INSERT INTO ai_jobs (
          id, user_id, model_id, reference_key, request_units, quoted_points,
          reserved_points, charged_points, provider_cost_micros, retail_amount_fen,
          status, pricing_snapshot_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, 'succeeded', ?, ?, ?)
      `).run(
        jobId,
        userId,
        model.id,
        scopedReferenceKey,
        points,
        points,
        points,
        model.upstream_cost_micros,
        model.retail_price_fen,
        JSON.stringify({ taskType, points }),
        timestamp,
        timestamp,
      );
      const balance = deductPoints(this.database, {
        userId,
        amount: points,
        transactionKind: 'reserve',
        referenceKey: `ai-job:${jobId}:reserve`,
        note: `${taskType} AI 任务`,
        jobId,
      });
      this.database.prepare(`
        INSERT INTO wallet_transactions (
          id, user_id, kind, amount, balance_after, generation_job_id,
          reference_key, note, created_at
        ) VALUES (?, ?, 'consume', 0, ?, ?, ?, ?, ?)
      `).run(randomUUID(), userId, balance, jobId, `ai-job:${jobId}:consume`, `${taskType} 结算完成`, timestamp);
      this.database.exec('COMMIT');
      return { accepted: true, balance, chargedPoints: points, idempotent: false };
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  private requireActiveOperationsAccess(userId: string) {
    const access = this.database.prepare(`
      SELECT expires_at, operations_access
      FROM user_entitlements WHERE user_id = ?
    `).get(userId) as { expires_at: string | null; operations_access: number } | undefined;
    if (!access?.operations_access
      || (access.expires_at !== null && Date.parse(access.expires_at) <= Date.now())) {
      throw new BusinessRuleError('需要有效的运营工作台会员。');
    }
  }

  aiConfiguration() {
    const settings = this.database.prepare(`SELECT * FROM ai_platform_settings WHERE id = 'global'`).get();
    const providers = (this.database.prepare(`
      SELECT id, name, protocol, base_url, capabilities_json, enabled, timeout_ms,
             max_concurrency, sort_order, encrypted_api_key IS NOT NULL AS has_api_key, updated_at
      FROM ai_providers ORDER BY sort_order, name
    `).all() as unknown as Array<Record<string, unknown>>).map((provider) => ({
      ...provider,
      capabilities: JSON.parse(String(provider.capabilities_json || '[]')),
    }));
    const models = (this.database.prepare(`
      SELECT m.*, p.name AS provider_name FROM ai_models m
      JOIN ai_providers p ON p.id = m.provider_id
      ORDER BY p.sort_order, m.capability, m.display_name
    `).all() as unknown as Array<Record<string, unknown>>).map((model) => ({
      ...model,
      pricing_dimensions: JSON.parse(String(model.pricing_dimensions_json || '{}')),
    }));
    return { settings, providers, models };
  }

  publicAiCatalog() {
    const settings = this.database.prepare(`
      SELECT enabled, text_enabled, image_enabled, video_enabled, audio_enabled,
             points_per_cny, updated_at
      FROM ai_platform_settings WHERE id = 'global'
    `).get();
    const models = this.database.prepare(`
      SELECT m.id, m.display_name, m.model_id, m.capability, m.billing_unit,
             m.retail_price_fen, m.points_cost, m.pricing_dimensions_json
      FROM ai_models m JOIN ai_providers p ON p.id = m.provider_id
      WHERE m.enabled = 1 AND p.enabled = 1
      ORDER BY m.capability, m.display_name
    `).all();
    return { settings, models };
  }

  adminMetrics() {
    return this.database.prepare(`
      SELECT
        (SELECT COALESCE(SUM(charged_points), 0) FROM ai_jobs WHERE status = 'succeeded') AS consumed_points,
        (SELECT COALESCE(SUM(provider_cost_micros), 0) FROM ai_jobs WHERE status = 'succeeded') AS provider_cost_micros,
        (SELECT COALESCE(SUM(retail_amount_fen), 0) FROM ai_jobs WHERE status = 'succeeded') AS retail_amount_fen,
        (SELECT COUNT(*) FROM ai_jobs WHERE status = 'succeeded') AS succeeded_jobs,
        (SELECT COUNT(*) FROM ai_jobs WHERE status = 'failed') AS failed_jobs,
        (SELECT COUNT(*) FROM payment_webhook_events WHERE status IN ('failed', 'rejected')) AS payment_alerts
    `).get();
  }

  adminAiJobs(limit = 200) {
    const safeLimit = Math.max(1, Math.min(500, Math.trunc(limit)));
    return this.database.prepare(`
      SELECT j.*, u.email AS user_email, m.display_name, m.model_id AS upstream_model_id,
             m.capability, p.name AS provider_name
      FROM ai_jobs j
      JOIN users u ON u.id = j.user_id
      JOIN ai_models m ON m.id = j.model_id
      JOIN ai_providers p ON p.id = m.provider_id
      ORDER BY j.created_at DESC LIMIT ?
    `).all(safeLimit);
  }

  adminPaymentEvents(limit = 200) {
    const safeLimit = Math.max(1, Math.min(500, Math.trunc(limit)));
    return {
      webhooks: this.database.prepare(`
        SELECT * FROM payment_webhook_events ORDER BY created_at DESC LIMIT ?
      `).all(safeLimit),
      transactions: this.database.prepare(`
        SELECT t.*, o.order_no, u.email AS user_email
        FROM payment_transactions t JOIN orders o ON o.id = t.order_id
        JOIN users u ON u.id = o.user_id ORDER BY t.created_at DESC LIMIT ?
      `).all(safeLimit),
      refunds: this.database.prepare(`
        SELECT r.*, o.order_no, u.email AS user_email
        FROM refunds r JOIN orders o ON o.id = r.order_id
        JOIN users u ON u.id = o.user_id ORDER BY r.created_at DESC LIMIT ?
      `).all(safeLimit),
    };
  }

  cancelManagedJob(jobId: string, adminId: string) {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const job = this.database.prepare('SELECT status FROM ai_jobs WHERE id = ?').get(jobId) as { status: string } | undefined;
      if (!job) throw new BusinessRuleError('AI 任务不存在。');
      if (!['reserved', 'running'].includes(job.status)) throw new BusinessRuleError('只有等待中或运行中的任务可以取消。');
      restoreReservedPoints(this.database, jobId, '管理员取消任务，退还预扣积分。');
      this.database.prepare(`UPDATE ai_jobs SET status = 'cancelled', charged_points = 0, error = ?, updated_at = ? WHERE id = ?`)
        .run('管理员取消任务。', nowIso(), jobId);
      audit(this.database, adminId, 'ai.job.cancelled', 'ai-job', jobId);
      const result = this.database.prepare('SELECT * FROM ai_jobs WHERE id = ?').get(jobId);
      this.database.exec('COMMIT');
      return result;
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  updateAiSettings(patch: Record<string, unknown>, adminId: string) {
    const current = this.database.prepare(`SELECT * FROM ai_platform_settings WHERE id = 'global'`)
      .get() as Record<string, number>;
    const booleanField = (patchName: string, databaseName: string) => patchName in patch
      ? (patch[patchName] === true
          ? 1
          : patch[patchName] === false
            ? 0
            : (() => { throw new BusinessRuleError(`${patchName} 必须是布尔值。`); })())
      : current[databaseName];
    const pointsPerCny = 'pointsPerCny' in patch ? Number(patch.pointsPerCny) : current.points_per_cny;
    if (!Number.isInteger(pointsPerCny) || pointsPerCny <= 0 || pointsPerCny > 1_000_000) {
      throw new BusinessRuleError('积分汇率必须是有效的正整数。');
    }
    this.database.prepare(`
      UPDATE ai_platform_settings SET enabled = ?, text_enabled = ?, image_enabled = ?,
        video_enabled = ?, audio_enabled = ?, points_per_cny = ?, updated_by = ?, updated_at = ?
      WHERE id = 'global'
    `).run(
      booleanField('enabled', 'enabled'),
      booleanField('textEnabled', 'text_enabled'),
      booleanField('imageEnabled', 'image_enabled'),
      booleanField('videoEnabled', 'video_enabled'),
      booleanField('audioEnabled', 'audio_enabled'),
      pointsPerCny,
      adminId,
      nowIso(),
    );
    audit(this.database, adminId, 'ai.settings.updated', 'ai-settings', 'global', patch);
    return this.aiConfiguration().settings;
  }

  updateAiProvider(
    providerId: string,
    patch: Record<string, unknown>,
    encryptedApiKey: string | undefined,
    adminId: string,
  ) {
    const current = this.database.prepare('SELECT * FROM ai_providers WHERE id = ?')
      .get(providerId) as Record<string, unknown> | undefined;
    if (!current) throw new BusinessRuleError('AI 服务商不存在。');
    const name = typeof patch.name === 'string' && patch.name.trim() ? patch.name.trim() : String(current.name);
    const baseUrl = typeof patch.baseUrl === 'string' ? patch.baseUrl.trim().replace(/\/+$/, '') : String(current.base_url);
    if (baseUrl && !providerUrlIsAllowed(baseUrl)) {
      throw new BusinessRuleError('服务地址必须使用 HTTPS；本地测试只允许 localhost 或 127.0.0.1 的 HTTP 地址。');
    }
    const enabled = 'enabled' in patch ? patch.enabled === true : Boolean(current.enabled);
    const timeoutMs = 'timeoutMs' in patch ? Number(patch.timeoutMs) : Number(current.timeout_ms);
    const maxConcurrency = 'maxConcurrency' in patch ? Number(patch.maxConcurrency) : Number(current.max_concurrency);
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 600_000) throw new BusinessRuleError('超时时间必须在 1 至 600 秒之间。');
    if (!Number.isInteger(maxConcurrency) || maxConcurrency < 1 || maxConcurrency > 100) throw new BusinessRuleError('并发限制必须在 1 至 100 之间。');
    this.database.prepare(`
      UPDATE ai_providers SET name = ?, base_url = ?, encrypted_api_key = COALESCE(?, encrypted_api_key),
        enabled = ?, timeout_ms = ?, max_concurrency = ?, updated_at = ? WHERE id = ?
    `).run(name, baseUrl, encryptedApiKey ?? null, enabled ? 1 : 0, timeoutMs, maxConcurrency, nowIso(), providerId);
    audit(this.database, adminId, 'ai.provider.updated', 'ai-provider', providerId, {
      name,
      baseUrl,
      enabled,
      timeoutMs,
      maxConcurrency,
      apiKeyUpdated: Boolean(encryptedApiKey),
    });
    return this.aiConfiguration().providers.find(
      (provider) => String((provider as Record<string, unknown>).id) === providerId,
    );
  }

  createAiProvider(input: Record<string, unknown>, encryptedApiKey: string | undefined, adminId: string) {
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    const baseUrl = typeof input.baseUrl === 'string' ? input.baseUrl.trim().replace(/\/+$/, '') : '';
    if (!name) throw new BusinessRuleError('服务商名称不能为空。');
    if (baseUrl && !providerUrlIsAllowed(baseUrl)) throw new BusinessRuleError('服务地址必须使用 HTTPS；本地测试可使用 localhost。');
    const timeoutMs = Number(input.timeoutMs ?? 180_000);
    const maxConcurrency = Number(input.maxConcurrency ?? 4);
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 600_000) throw new BusinessRuleError('超时时间必须在 1 至 600 秒之间。');
    if (!Number.isInteger(maxConcurrency) || maxConcurrency < 1 || maxConcurrency > 100) throw new BusinessRuleError('并发限制必须在 1 至 100 之间。');
    const capabilities = Array.isArray(input.capabilities)
      ? input.capabilities.filter((value): value is string => typeof value === 'string')
      : ['text', 'image'];
    const id = `provider-${randomUUID()}`;
    const timestamp = nowIso();
    this.database.prepare(`
      INSERT INTO ai_providers (
        id, name, protocol, base_url, encrypted_api_key, capabilities_json, enabled,
        timeout_ms, max_concurrency, sort_order, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 100, ?, ?)
    `).run(
      id, name, typeof input.protocol === 'string' ? input.protocol : 'openai-compatible',
      baseUrl, encryptedApiKey ?? null, JSON.stringify(capabilities), input.enabled === true ? 1 : 0,
      timeoutMs, maxConcurrency, timestamp, timestamp,
    );
    audit(this.database, adminId, 'ai.provider.created', 'ai-provider', id, { name, baseUrl, capabilities });
    return this.aiConfiguration().providers.find((provider) => String((provider as Record<string, unknown>).id) === id);
  }

  deleteAiProvider(providerId: string, adminId: string) {
    if (providerId === 'platform-managed') throw new BusinessRuleError('默认平台服务商不能删除，可以关闭。');
    const jobs = this.database.prepare(`
      SELECT COUNT(*) AS count FROM ai_jobs j JOIN ai_models m ON m.id = j.model_id WHERE m.provider_id = ?
    `).get(providerId) as { count: number };
    if (jobs.count) throw new BusinessRuleError('该服务商已有历史任务，请关闭而不是删除。');
    this.database.prepare('DELETE FROM ai_models WHERE provider_id = ?').run(providerId);
    const result = this.database.prepare('DELETE FROM ai_providers WHERE id = ?').run(providerId);
    if (!result.changes) throw new BusinessRuleError('AI 服务商不存在。');
    audit(this.database, adminId, 'ai.provider.deleted', 'ai-provider', providerId);
  }

  aiProviderCredential(providerId: string) {
    const provider = this.database.prepare(`
      SELECT id, base_url, encrypted_api_key, timeout_ms FROM ai_providers WHERE id = ?
    `).get(providerId) as {
      id: string;
      base_url: string;
      encrypted_api_key: string | null;
      timeout_ms: number;
    } | undefined;
    if (!provider) throw new BusinessRuleError('AI 服务商不存在。');
    if (!provider.base_url) throw new BusinessRuleError('请先填写 API Base URL。');
    if (!provider.encrypted_api_key) throw new BusinessRuleError('请先保存平台共享 API Key。');
    return provider;
  }

  updateAiModel(modelId: string, patch: Record<string, unknown>, adminId: string) {
    const current = this.database.prepare('SELECT * FROM ai_models WHERE id = ?')
      .get(modelId) as Record<string, unknown> | undefined;
    if (!current) throw new BusinessRuleError('AI 模型不存在。');
    const text = (key: string, currentKey: string) => typeof patch[key] === 'string' && String(patch[key]).trim()
      ? String(patch[key]).trim()
      : String(current[currentKey]);
    const integer = (key: string, currentKey: string) => key in patch ? Number(patch[key]) : Number(current[currentKey]);
    const displayName = text('displayName', 'display_name');
    const upstreamCostMicros = integer('upstreamCostMicros', 'upstream_cost_micros');
    const retailPriceFen = integer('retailPriceFen', 'retail_price_fen');
    const pointsCost = integer('pointsCost', 'points_cost');
    const inputPointsPerMillion = integer('inputPointsPerMillion', 'input_points_per_million');
    const outputPointsPerMillion = integer('outputPointsPerMillion', 'output_points_per_million');
    for (const value of [upstreamCostMicros, retailPriceFen, pointsCost, inputPointsPerMillion, outputPointsPerMillion]) {
      if (!Number.isInteger(value) || value < 0) throw new BusinessRuleError('模型成本、售价和积分必须是非负整数。');
    }
    const enabled = 'enabled' in patch ? patch.enabled === true : Boolean(current.enabled);
    const dimensions = 'pricingDimensions' in patch ? JSON.stringify(patch.pricingDimensions ?? {}) : String(current.pricing_dimensions_json);
    this.database.prepare(`
      UPDATE ai_models SET display_name = ?, upstream_cost_micros = ?, upstream_currency = ?,
        retail_price_fen = ?, points_cost = ?, input_points_per_million = ?, output_points_per_million = ?,
        pricing_dimensions_json = ?, enabled = ?,
        version = version + 1, updated_at = ? WHERE id = ?
    `).run(
      displayName,
      upstreamCostMicros,
      text('upstreamCurrency', 'upstream_currency').toUpperCase(),
      retailPriceFen,
      pointsCost,
      inputPointsPerMillion,
      outputPointsPerMillion,
      dimensions,
      enabled ? 1 : 0,
      nowIso(),
      modelId,
    );
    audit(this.database, adminId, 'ai.model.updated', 'ai-model', modelId, {
      displayName,
      upstreamCostMicros,
      retailPriceFen,
      pointsCost,
      enabled,
    });
    return this.aiConfiguration().models.find(
      (model) => String((model as Record<string, unknown>).id) === modelId,
    );
  }

  createAiModel(input: Record<string, unknown>, adminId: string) {
    const providerId = typeof input.providerId === 'string' && input.providerId.trim()
      ? input.providerId.trim()
      : 'platform-managed';
    const provider = this.database.prepare('SELECT id FROM ai_providers WHERE id = ?')
      .get(providerId);
    if (!provider) throw new BusinessRuleError('AI 服务商不存在。');
    const displayName = typeof input.displayName === 'string' ? input.displayName.trim() : '';
    const modelId = typeof input.modelId === 'string' ? input.modelId.trim() : '';
    if (!displayName || !modelId) throw new BusinessRuleError('模型名称和模型 ID 不能为空。');
    const capabilities = new Set<AiCapability>(['text', 'image', 'video', 'audio', 'multimodal']);
    const capability = input.capability as AiCapability;
    if (!capabilities.has(capability)) throw new BusinessRuleError('模型能力类型无效。');
    const endpoints = new Set(['chat/completions', 'images/generations', 'images/edits', 'videos/generations', 'audio/speech']);
    const endpointPath = typeof input.endpointPath === 'string' ? input.endpointPath.replace(/^\/+|v1\//g, '') : '';
    if (!endpoints.has(endpointPath)) throw new BusinessRuleError('模型接口路径不在允许列表中。');
    const billingUnits = new Set(['request', 'image', 'second', 'token', 'character']);
    const billingUnit = typeof input.billingUnit === 'string' ? input.billingUnit : '';
    if (!billingUnits.has(billingUnit)) throw new BusinessRuleError('模型计费单位无效。');
    const upstreamCostMicros = Number(input.upstreamCostMicros ?? 0);
    const retailPriceFen = Number(input.retailPriceFen ?? 0);
    const pointsCost = Number(input.pointsCost ?? 0);
    const inputPointsPerMillion = Number(input.inputPointsPerMillion ?? 0);
    const outputPointsPerMillion = Number(input.outputPointsPerMillion ?? 0);
    for (const value of [upstreamCostMicros, retailPriceFen, pointsCost, inputPointsPerMillion, outputPointsPerMillion]) {
      if (!Number.isInteger(value) || value < 0) throw new BusinessRuleError('模型成本、售价和积分必须是非负整数。');
    }
    const id = `model-${randomUUID()}`;
    const timestamp = nowIso();
    this.database.prepare(`
      INSERT INTO ai_models (
        id, provider_id, display_name, model_id, capability, endpoint_path,
        billing_unit, upstream_cost_micros, upstream_currency, retail_price_fen,
        points_cost, input_points_per_million, output_points_per_million,
        pricing_dimensions_json, enabled, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      providerId,
      displayName,
      modelId,
      capability,
      endpointPath,
      billingUnit,
      upstreamCostMicros,
      typeof input.upstreamCurrency === 'string' ? input.upstreamCurrency.toUpperCase() : 'CNY',
      retailPriceFen,
      pointsCost,
      inputPointsPerMillion,
      outputPointsPerMillion,
      JSON.stringify(input.pricingDimensions ?? {}),
      input.enabled === true ? 1 : 0,
      timestamp,
      timestamp,
    );
    audit(this.database, adminId, 'ai.model.created', 'ai-model', id, {
      providerId,
      displayName,
      modelId,
      capability,
      endpointPath,
      billingUnit,
      pointsCost,
    });
    return this.aiConfiguration().models.find(
      (model) => String((model as Record<string, unknown>).id) === id,
    );
  }

  deleteAiModel(modelId: string, adminId: string) {
    const jobs = this.database.prepare('SELECT COUNT(*) AS count FROM ai_jobs WHERE model_id = ?')
      .get(modelId) as { count: number };
    if (jobs.count) throw new BusinessRuleError('该模型已有历史任务，请关闭而不是删除。');
    const result = this.database.prepare('DELETE FROM ai_models WHERE id = ?').run(modelId);
    if (!result.changes) throw new BusinessRuleError('AI 模型不存在。');
    audit(this.database, adminId, 'ai.model.deleted', 'ai-model', modelId);
  }

  reserveManagedJob(options: {
    userId: string;
    requestedModel: string;
    endpointPath: string;
    units: number;
    referenceKey: string;
    inputTokens?: number;
    maxOutputTokens?: number;
    characters?: number;
  }) {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const scopedReferenceKey = `user:${options.userId}:${options.referenceKey}`;
      const existing = this.database.prepare(`
        SELECT * FROM ai_jobs WHERE user_id = ? AND reference_key IN (?, ?)
      `).get(options.userId, scopedReferenceKey, options.referenceKey) as Record<string, unknown> | undefined;
      if (existing) throw new BusinessRuleError('该 AI 请求已经提交，请勿重复执行。');
      const user = this.database.prepare('SELECT role FROM users WHERE id = ?')
        .get(options.userId) as { role: UserRole } | undefined;
      if (user?.role !== 'admin') this.requireActiveOperationsAccess(options.userId);
      ensureWallet(this.database, options.userId);
      const settings = this.database.prepare(`SELECT * FROM ai_platform_settings WHERE id = 'global'`)
        .get() as Record<string, number>;
      if (!settings.enabled) throw new BusinessRuleError('平台 AI 服务当前已关闭。');
      const cleanEndpoint = options.endpointPath.replace(/^v1\//, '');
      const model = this.resolveRuntimeModel(options.requestedModel, cleanEndpoint);
      const capabilitySetting = model.capability === 'multimodal' ? 'text_enabled' : `${model.capability}_enabled`;
      if (!settings[capabilitySetting]) throw new BusinessRuleError(`平台${model.capability}模型服务当前已关闭。`);
      if (!model.provider_enabled || !model.model_enabled) throw new BusinessRuleError('该 AI 模型当前已停用。');
      if (!model.base_url) throw new BusinessRuleError('AI 服务商地址尚未配置。');
      const staleJobs = this.database.prepare(`
        SELECT j.id FROM ai_jobs j JOIN ai_models m ON m.id = j.model_id
        WHERE m.provider_id = ? AND j.status = 'running' AND j.updated_at < ?
      `).all(model.provider_id, new Date(Date.now() - 24 * 60 * 60_000).toISOString()) as unknown as Array<{ id: string }>;
      for (const stale of staleJobs) {
        restoreReservedPoints(this.database, stale.id, 'AI 任务超时，系统自动退还预扣积分。');
        this.database.prepare(`UPDATE ai_jobs SET status = 'failed', charged_points = 0, error = ?, updated_at = ? WHERE id = ?`)
          .run('上游任务超时，系统已自动释放积分。', nowIso(), stale.id);
      }
      const running = this.database.prepare(`
        SELECT COUNT(*) AS count FROM ai_jobs j JOIN ai_models m ON m.id = j.model_id
        WHERE m.provider_id = ? AND j.status = 'running'
      `).get(model.provider_id) as { count: number };
      if (Number(running.count) >= Math.max(1, model.max_concurrency)) {
        throw new BusinessRuleError('当前模型服务已达到并发上限，请稍后重试。');
      }
      const requestedUnits = model.billing_unit === 'character' ? options.characters ?? options.units : options.units;
      const units = Math.max(1, Math.min(1_000_000, Math.trunc(requestedUnits)));
      const points = user?.role === 'admin' ? 0 : pointsForModel(model, units, {
        inputTokens: options.inputTokens,
        outputTokens: options.maxOutputTokens,
        units,
      });
      const timestamp = nowIso();
      const jobId = randomUUID();
      const snapshot = {
        modelId: model.model_id,
        displayName: model.display_name,
        capability: model.capability,
        billingUnit: model.billing_unit,
        units,
        upstreamCostMicros: model.upstream_cost_micros,
        upstreamCurrency: model.upstream_currency,
        retailPriceFen: model.retail_price_fen,
        points,
        pricingDimensions: parsePricingDimensions(model.pricing_dimensions_json),
        inputPointsPerMillion: model.input_points_per_million,
        outputPointsPerMillion: model.output_points_per_million,
      };
      this.database.prepare(`
        INSERT INTO ai_jobs (
          id, user_id, model_id, reference_key, request_units, quoted_points,
          reserved_points, charged_points, provider_cost_micros, retail_amount_fen,
          status, pricing_snapshot_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'reserved', ?, ?, ?)
      `).run(
        jobId,
        options.userId,
        model.id,
        scopedReferenceKey,
        units,
        points,
        points,
        model.upstream_cost_micros * units,
        model.retail_price_fen * units,
        JSON.stringify(snapshot),
        timestamp,
        timestamp,
      );
      if (points > 0) {
        deductPoints(this.database, {
          userId: options.userId,
          amount: points,
          transactionKind: 'reserve',
          referenceKey: `ai-job:${jobId}:reserve`,
          note: `${model.display_name} 预扣积分`,
          jobId,
        });
      }
      this.database.prepare(`UPDATE ai_jobs SET status = 'running', updated_at = ? WHERE id = ?`)
        .run(timestamp, jobId);
      this.database.exec('COMMIT');
      return { jobId, points, units, model, snapshot };
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  private resolveRuntimeModel(requestedModel: string, endpointPath: string) {
    const exact = this.database.prepare(`
      SELECT m.*, m.enabled AS model_enabled, p.name AS provider_name, p.protocol,
             p.base_url, p.encrypted_api_key, p.enabled AS provider_enabled, p.timeout_ms, p.max_concurrency
      FROM ai_models m JOIN ai_providers p ON p.id = m.provider_id
      WHERE m.model_id = ? AND m.endpoint_path = ? ORDER BY m.enabled DESC LIMIT 1
    `).get(requestedModel, endpointPath) as AiModelRuntimeRow | undefined;
    if (exact) return exact;
    if (endpointPath === 'images/edits') {
      const editFallback = this.database.prepare(`
        SELECT m.*, m.enabled AS model_enabled, p.name AS provider_name, p.protocol,
               p.base_url, p.encrypted_api_key, p.enabled AS provider_enabled, p.timeout_ms, p.max_concurrency
        FROM ai_models m JOIN ai_providers p ON p.id = m.provider_id
        WHERE m.model_id = ? AND m.endpoint_path = 'images/generations' ORDER BY m.enabled DESC LIMIT 1
      `).get(requestedModel) as AiModelRuntimeRow | undefined;
      if (editFallback) return editFallback;
    }
    if (/^gpt-image-2-(?:2k|4k)$/i.test(requestedModel)) {
      const fallback = this.database.prepare(`
        SELECT m.*, m.enabled AS model_enabled, p.name AS provider_name, p.protocol,
               p.base_url, p.encrypted_api_key, p.enabled AS provider_enabled, p.timeout_ms, p.max_concurrency
        FROM ai_models m JOIN ai_providers p ON p.id = m.provider_id
        WHERE m.model_id = 'gpt-image-2' AND m.endpoint_path = ? LIMIT 1
      `).get(endpointPath) as AiModelRuntimeRow | undefined;
      if (fallback) return fallback;
    }
    throw new BusinessRuleError('该请求模型没有配置积分价格。');
  }

  markManagedJobPending(jobId: string, providerJobId = '') {
    this.database.prepare(`
      UPDATE ai_jobs SET provider_job_id = NULLIF(?, ''), status = 'running', updated_at = ?
      WHERE id = ? AND status IN ('reserved', 'running')
    `).run(providerJobId.slice(0, 240), nowIso(), jobId);
    return this.database.prepare('SELECT * FROM ai_jobs WHERE id = ?').get(jobId);
  }

  managedJobForUser(jobId: string, userId: string) {
    return this.database.prepare(`
      SELECT j.id, j.user_id, j.provider_job_id, j.status, j.quoted_points,
             j.reserved_points, j.charged_points, j.error, j.created_at, j.updated_at,
              m.endpoint_path, m.pricing_dimensions_json,
              p.base_url, p.encrypted_api_key, p.timeout_ms
      FROM ai_jobs j
      JOIN ai_models m ON m.id = j.model_id
      JOIN ai_providers p ON p.id = m.provider_id
      WHERE j.id = ? AND j.user_id = ?
    `).get(jobId, userId) as {
      id: string;
      user_id: string;
      provider_job_id: string | null;
      status: string;
      quoted_points: number;
      reserved_points: number;
      charged_points: number;
      error: string | null;
      created_at: string;
      updated_at: string;
      endpoint_path: string;
      pricing_dimensions_json: string;
      timeout_ms: number;
      base_url: string;
      encrypted_api_key: string | null;
    } | undefined;
  }

  failStaleManagedJobs(olderThanIso: string) {
    const jobs = this.database.prepare(`
      SELECT id FROM ai_jobs
      WHERE status IN ('reserved', 'running') AND updated_at < ?
      ORDER BY updated_at ASC LIMIT 500
    `).all(olderThanIso) as unknown as Array<{ id: string }>;
    for (const job of jobs) {
      this.settleManagedJob(job.id, false, 'AI 异步任务超过 24 小时未完成，系统已自动退还预扣积分。');
    }
    return jobs.length;
  }

  settleManagedJob(jobId: string, success: boolean, error = '', usage: ManagedUsage = {}) {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const job = this.database.prepare(`
        SELECT j.*, m.billing_unit, m.points_cost, m.input_points_per_million,
               m.output_points_per_million, m.pricing_dimensions_json
        FROM ai_jobs j JOIN ai_models m ON m.id = j.model_id WHERE j.id = ?
      `).get(jobId) as {
        id: string; user_id: string; status: string; reserved_points: number;
        request_units: number; billing_unit: AiModelRuntimeRow['billing_unit']; points_cost: number;
        input_points_per_million: number; output_points_per_million: number; pricing_dimensions_json: string;
      } | undefined;
      if (!job) throw new BusinessRuleError('AI 任务不存在。');
      if (job.status === 'succeeded' || job.status === 'failed' || job.status === 'cancelled') {
        this.database.exec('COMMIT');
        return job;
      }
      const timestamp = nowIso();
      if (success) {
        const hasActualUsage = Number.isFinite(usage.units)
          || Number.isFinite(usage.inputTokens)
          || Number.isFinite(usage.outputTokens);
        const actualPoints = hasActualUsage
          ? Math.min(job.reserved_points, pointsForModel(job, usage.units ?? job.request_units, usage))
          : job.reserved_points;
        const refundAmount = Math.max(0, job.reserved_points - actualPoints);
        if (refundAmount > 0) {
          restoreReservedAmount(this.database, job.id, refundAmount, 'AI 任务按实际用量结算，退还未使用积分。', 'partial-refund');
        }
        const wallet = this.database.prepare('SELECT balance FROM wallets WHERE user_id = ?')
          .get(job.user_id) as { balance: number };
        this.database.prepare(`
          INSERT INTO wallet_transactions (
            id, user_id, kind, amount, balance_after, generation_job_id,
            reference_key, note, created_at
          ) VALUES (?, ?, 'consume', 0, ?, ?, ?, 'AI 任务结算完成', ?)
        `).run(randomUUID(), job.user_id, wallet.balance, job.id, `ai-job:${job.id}:consume`, timestamp);
        this.database.prepare(`
          UPDATE ai_jobs SET status = 'succeeded', charged_points = ?,
            error = NULL, updated_at = ? WHERE id = ?
        `).run(actualPoints, timestamp, job.id);
      } else {
        restoreReservedPoints(this.database, job.id, 'AI 任务失败，退还预扣积分');
        this.database.prepare(`
          UPDATE ai_jobs SET status = 'failed', charged_points = 0, error = ?, updated_at = ? WHERE id = ?
        `).run(error.slice(0, 1000), timestamp, job.id);
      }
      const result = this.database.prepare('SELECT * FROM ai_jobs WHERE id = ?').get(job.id);
      this.database.exec('COMMIT');
      return result;
    } catch (settlementError) {
      this.database.exec('ROLLBACK');
      throw settlementError;
    }
  }
}
