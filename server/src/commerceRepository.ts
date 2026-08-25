import { createHash, randomUUID } from 'node:crypto';
import { BusinessRuleError } from './businessError.js';
import type { BusinessDatabase } from './database.js';

type UserRole = 'customer' | 'admin';
type AiCapability = 'text' | 'image' | 'video' | 'audio' | 'multimodal';
type ChargeCategory = 'skill_reasoning' | 'image_generation' | 'video_generation' | 'audio_generation';
type ProviderMode = 'platform' | 'custom';
type ImageRequestProtocol = 'auto' | 'openai-images' | 'openai-chat' | 'gemini-native';
type AiRouteProviderScope = 'shared' | 'admin';

function normalizeImageRequestProtocol(value: unknown, capability: AiCapability) : ImageRequestProtocol {
  if (capability !== 'image') return 'auto';
  if (value === 'openai-images' || value === 'openai-chat' || value === 'gemini-native') return value;
  return 'auto';
}

function effectiveImageRequestProtocol(value: unknown, capability: AiCapability): ImageRequestProtocol {
  const normalized = normalizeImageRequestProtocol(value, capability);
  return capability === 'image' && normalized === 'auto' ? 'openai-images' : normalized;
}

function providerSupportsCapability(capabilitiesJson: unknown, capability: AiCapability) {
  let capabilities: unknown;
  try {
    capabilities = JSON.parse(String(capabilitiesJson || '[]'));
  } catch {
    capabilities = [];
  }
  const requiredCapability = capability === 'multimodal' ? 'text' : capability;
  return Array.isArray(capabilities) && capabilities.includes(requiredCapability);
}

function normalizeAiRouteProviderScope(value: unknown): AiRouteProviderScope {
  if (value === undefined || value === null || value === '' || value === 'admin') return 'admin';
  if (value === 'shared') return value;
  throw new BusinessRuleError('AI 路由服务商来源无效。');
}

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
  minimum_retail_price_fen: number;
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
  version: number;
}

interface AdminAiProviderCredential {
  id: string;
  name: string;
  protocol: string;
  base_url: string;
  encrypted_api_key: string | null;
  timeout_ms: number;
  max_concurrency: number;
}

interface AdminAiRuntimeProvider extends AdminAiProviderCredential {
  model_id: string;
  request_protocol?: ImageRequestProtocol;
  provider_scope: AiRouteProviderScope;
  route_source: 'binding' | 'capability';
  role: 'primary' | 'backup';
}

interface AdminAiRuntimeProviderAttempt extends AdminAiRuntimeProvider {
  attempted_at?: string;
  error?: string;
  status?: number;
}

interface AdminAiDiscoveredModelInput {
  modelId: string;
  displayName?: string;
  capabilities?: string[];
}

interface ManagedUsage {
  inputTokens?: number;
  outputTokens?: number;
  units?: number;
}

interface SkillRunQuoteItemInput {
  itemKey: string;
  chargeCategory: ChargeCategory;
  providerMode: ProviderMode;
  requestedModel?: string;
  endpointPath?: string;
  units?: number;
  inputTokens?: number;
  maxOutputTokens?: number;
  characters?: number;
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

function capabilitySettingName(capability: AiCapability) {
  return capability === 'multimodal' ? 'text_enabled' : `${capability}_enabled`;
}

function adminRouteCapability(capability: AiCapability) {
  return capability === 'multimodal' ? 'text' : capability;
}

function catalogEndpointForCapability(capability: AiCapability) {
  if (capability === 'image') return 'images/generations';
  if (capability === 'video') return 'videos/generations';
  if (capability === 'audio') return 'audio/speech';
  return 'chat/completions';
}

function catalogBillingUnitForCapability(capability: AiCapability) {
  if (capability === 'image') return 'image';
  if (capability === 'video') return 'second';
  if (capability === 'audio') return 'character';
  return 'request';
}

function chargeCategoryForCapability(capability: AiCapability): ChargeCategory {
  if (capability === 'image') return 'image_generation';
  if (capability === 'video') return 'video_generation';
  if (capability === 'audio') return 'audio_generation';
  return 'skill_reasoning';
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
    '旧版创作算力迁移为统一运营积分',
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
    skillRunId?: string;
  },
) {
  if (!Number.isInteger(options.amount) || options.amount <= 0) {
    throw new BusinessRuleError('积分扣减数量必须是正整数。');
  }
  const timestamp = nowIso();
  expireWalletLots(database, options.userId, timestamp);
  const wallet = database.prepare('SELECT balance FROM wallets WHERE user_id = ?')
    .get(options.userId) as { balance: number };
  if (wallet.balance < options.amount) throw new BusinessRuleError('运营积分不足，请先充值。');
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
    if (options.skillRunId) {
      database.prepare(`
        INSERT INTO skill_run_wallet_allocations (skill_run_id, lot_id, amount) VALUES (?, ?, ?)
      `).run(options.skillRunId, lot.id, used);
    }
    remaining -= used;
  }
  if (remaining) throw new BusinessRuleError('积分批次余额异常，请联系管理员。');
  const nextBalance = wallet.balance - options.amount;
  database.prepare('UPDATE wallets SET balance = ?, updated_at = ? WHERE user_id = ?')
    .run(nextBalance, timestamp, options.userId);
  database.prepare(`
    INSERT INTO wallet_transactions (
      id, user_id, kind, amount, balance_after, generation_job_id, skill_run_id,
      reference_key, note, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    randomUUID(),
    options.userId,
    options.transactionKind,
    -options.amount,
    nextBalance,
    options.jobId ?? null,
    options.skillRunId ?? null,
    options.referenceKey,
    options.note,
    timestamp,
  );
  return nextBalance;
}

function restoreSkillRunReservedAmount(
  database: BusinessDatabase,
  skillRunId: string,
  amount: number,
  note: string,
  referenceSuffix = 'refund',
) {
  const run = database.prepare(`
    SELECT user_id, reserved_points, refunded_points FROM skill_runs WHERE id = ?
  `).get(skillRunId) as { user_id: string; reserved_points: number; refunded_points: number } | undefined;
  if (!run) throw new BusinessRuleError('Skill 运行记录不存在。');
  const refundable = Math.max(0, run.reserved_points - run.refunded_points);
  const requestedAmount = Math.max(0, Math.min(amount, refundable));
  if (!requestedAmount) return 0;
  const allocations = database.prepare(`
    SELECT lot_id, amount FROM skill_run_wallet_allocations WHERE skill_run_id = ?
  `).all(skillRunId) as unknown as Array<{ lot_id: string; amount: number }>;
  const timestamp = nowIso();
  let remaining = requestedAmount;
  for (const allocation of allocations) {
    if (!remaining) break;
    const refund = Math.min(remaining, allocation.amount);
    database.prepare(`
      UPDATE wallet_lots SET remaining_amount = remaining_amount + ?, updated_at = ? WHERE id = ?
    `).run(refund, timestamp, allocation.lot_id);
    if (refund === allocation.amount) {
      database.prepare('DELETE FROM skill_run_wallet_allocations WHERE skill_run_id = ? AND lot_id = ?')
        .run(skillRunId, allocation.lot_id);
    } else {
      database.prepare('UPDATE skill_run_wallet_allocations SET amount = amount - ? WHERE skill_run_id = ? AND lot_id = ?')
        .run(refund, skillRunId, allocation.lot_id);
    }
    remaining -= refund;
  }
  const refunded = requestedAmount - remaining;
  if (!refunded) return 0;
  const wallet = database.prepare('SELECT balance FROM wallets WHERE user_id = ?')
    .get(run.user_id) as { balance: number };
  const nextBalance = wallet.balance + refunded;
  database.prepare('UPDATE wallets SET balance = ?, updated_at = ? WHERE user_id = ?')
    .run(nextBalance, timestamp, run.user_id);
  database.prepare(`
    INSERT INTO wallet_transactions (
      id, user_id, kind, amount, balance_after, skill_run_id,
      reference_key, note, created_at
    ) VALUES (?, ?, 'refund', ?, ?, ?, ?, ?, ?)
  `).run(
    randomUUID(),
    run.user_id,
    refunded,
    nextBalance,
    skillRunId,
    `skill-run:${skillRunId}:${referenceSuffix}`,
    note,
    timestamp,
  );
  database.prepare('UPDATE skill_runs SET refunded_points = refunded_points + ?, updated_at = ? WHERE id = ?')
    .run(refunded, timestamp, skillRunId);
  return refunded;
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
        SELECT o.*, o.product_kind_snapshot AS kind,
               o.membership_days_snapshot AS membership_days,
               o.granted_ai_points_snapshot AS granted_ai_points,
               o.granted_compute_credits_snapshot AS granted_compute_credits,
               o.product_name_snapshot AS product_name
        FROM orders o WHERE o.id = ?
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
      this.database.prepare(`
        UPDATE payment_attempts SET status = 'paid', updated_at = ?, closed_at = ?
        WHERE order_id = ? AND channel = 'wechat-native'
      `).run(timestamp, timestamp, order.id);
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
          ? `${order.product_name} 已完成支付，永久权益和 ${grantedPoints} 运营积分已到账，积分永久有效。`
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
      SELECT o.*, o.product_name_snapshot AS product_name,
             o.product_kind_snapshot AS product_kind
      FROM orders o WHERE o.id = ?
    `).get(orderId);
  }

  activePaymentAttempt(orderId: string) {
    return this.database.prepare(`
      SELECT * FROM payment_attempts
      WHERE order_id = ? AND channel = 'wechat-native'
        AND status = 'pending' AND code_url IS NOT NULL AND expires_at > ?
    `).get(orderId, nowIso()) as Record<string, unknown> | undefined;
  }

  beginPaymentAttempt(orderId: string, orderNo: string, expiresAt: string) {
    const timestamp = nowIso();
    this.database.prepare(`
      INSERT INTO payment_attempts (
        id, order_id, channel, status, provider_order_no, expires_at, created_at, updated_at
      ) VALUES (?, ?, 'wechat-native', 'creating', ?, ?, ?, ?)
      ON CONFLICT(order_id, channel) DO UPDATE SET
        status = 'creating', code_url = NULL, error_code = NULL, error = NULL,
        expires_at = excluded.expires_at, updated_at = excluded.updated_at, closed_at = NULL
    `).run(randomUUID(), orderId, orderNo, expiresAt, timestamp, timestamp);
  }

  completePaymentAttempt(orderId: string, codeUrl: string) {
    this.database.prepare(`
      UPDATE payment_attempts SET status = 'pending', code_url = ?, error_code = NULL,
        error = NULL, updated_at = ? WHERE order_id = ? AND channel = 'wechat-native'
    `).run(codeUrl, nowIso(), orderId);
  }

  failPaymentAttempt(orderId: string, error: string, errorCode = '') {
    this.database.prepare(`
      UPDATE payment_attempts SET status = 'failed', error_code = ?, error = ?, updated_at = ?
      WHERE order_id = ? AND channel = 'wechat-native'
    `).run(errorCode || null, error.slice(0, 500), nowIso(), orderId);
  }

  markPaymentAttemptClosed(orderId: string) {
    const timestamp = nowIso();
    this.database.prepare(`
      UPDATE payment_attempts SET status = 'closed', updated_at = ?, closed_at = ?
      WHERE order_id = ? AND channel = 'wechat-native'
    `).run(timestamp, timestamp, orderId);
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

  updateRefundState(
    refundNo: string,
    status: 'processing' | 'succeeded' | 'failed' | 'closed',
    patch: {
      providerRefundId?: string;
      error?: string;
      errorCode?: string;
      incrementRetry?: boolean;
    } = {},
    actorUserId: string | null = null,
  ) {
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
          error_code = ?, error = ?, retry_count = retry_count + ?, last_synced_at = ?,
          updated_at = ?, completed_at = CASE WHEN ? = 'succeeded' THEN ? ELSE completed_at END
        WHERE out_refund_no = ?
      `).run(
        status,
        patch.providerRefundId ?? null,
        patch.errorCode || null,
        patch.error?.slice(0, 500) ?? null,
        patch.incrementRetry ? 1 : 0,
        timestamp,
        timestamp,
        status,
        timestamp,
        refundNo,
      );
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

  refundByNumber(refundNo: string) {
    return this.database.prepare(`
      SELECT r.*, o.order_no, o.amount_cents AS order_amount_cents
      FROM refunds r JOIN orders o ON o.id = r.order_id
      WHERE r.out_refund_no = ?
    `).get(refundNo) as Record<string, unknown> | undefined;
  }

  refundsForReconciliation(limit = 50) {
    const safeLimit = Math.max(1, Math.min(200, Math.trunc(limit)));
    return this.database.prepare(`
      SELECT r.*, o.order_no, o.amount_cents AS order_amount_cents
      FROM refunds r JOIN orders o ON o.id = r.order_id
      WHERE r.status IN ('pending', 'processing')
      ORDER BY COALESCE(r.last_synced_at, r.created_at), r.created_at
      LIMIT ?
    `).all(safeLimit) as unknown as Array<Record<string, unknown>>;
  }

  prepareRefundRetry(refundNo: string, actorUserId: string) {
    const result = this.database.prepare(`
      UPDATE refunds SET status = 'pending', error_code = NULL, error = NULL,
        retry_count = retry_count + 1, updated_at = ?
      WHERE out_refund_no = ? AND status = 'failed'
    `).run(nowIso(), refundNo);
    if (!result.changes) throw new BusinessRuleError('只有失败的退款单可以重试。');
    audit(this.database, actorUserId, 'refund.retry', 'refund', refundNo);
    return this.refundByNumber(refundNo)!;
  }

  processVerifiedRefundEvent(options: {
    eventId: string;
    payloadHash: string;
    refundNo: string;
    orderNo: string;
    providerRefundId: string;
    amountCents: number;
    status: 'processing' | 'succeeded' | 'failed' | 'closed';
    error?: string;
    errorCode?: string;
  }) {
    const existingEvent = this.database.prepare(`
      SELECT status FROM payment_webhook_events WHERE channel = 'wechat-refund' AND event_id = ?
    `).get(options.eventId) as { status: string } | undefined;
    if (existingEvent?.status === 'processed') return this.refundByNumber(options.refundNo);
    this.database.prepare(`
      INSERT OR IGNORE INTO payment_webhook_events (
        id, channel, event_id, payload_hash, status, created_at
      ) VALUES (?, 'wechat-refund', ?, ?, 'received', ?)
    `).run(randomUUID(), options.eventId, options.payloadHash, nowIso());
    try {
      const refund = this.refundByNumber(options.refundNo);
      if (!refund) throw new BusinessRuleError('退款回调对应的本站退款单不存在。');
      if (String(refund.order_no) !== options.orderNo) {
        throw new BusinessRuleError('退款回调订单号与本站退款单不一致。');
      }
      if (Number(refund.amount_cents) !== options.amountCents) {
        throw new BusinessRuleError('退款回调金额与本站退款单不一致。');
      }
      const result = this.updateRefundState(options.refundNo, options.status, {
        providerRefundId: options.providerRefundId,
        error: options.error,
        errorCode: options.errorCode,
      });
      this.database.prepare(`
        UPDATE payment_webhook_events SET status = 'processed', processed_at = ?
        WHERE channel = 'wechat-refund' AND event_id = ?
      `).run(nowIso(), options.eventId);
      return result;
    } catch (error) {
      this.database.prepare(`
        UPDATE payment_webhook_events SET status = 'rejected', error = ?, processed_at = ?
        WHERE channel = 'wechat-refund' AND event_id = ?
      `).run(error instanceof Error ? error.message.slice(0, 500) : '退款回调处理失败。', nowIso(), options.eventId);
      throw error;
    }
  }

  cancelPendingOrderByGateway(orderId: string, actorUserId: string | null = null, note = '微信支付订单已关闭。') {
    const result = this.database.prepare(`UPDATE orders SET payment_status = 'cancelled', admin_note = ?, updated_at = ? WHERE id = ? AND payment_status = 'pending'`)
      .run(note.slice(0, 240), nowIso(), orderId);
    if (result.changes > 0) {
      this.markPaymentAttemptClosed(orderId);
      audit(this.database, actorUserId, 'order.cancelled', 'order', orderId, { note, channel: 'wechat-native' });
    }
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
    const order = this.database.prepare('SELECT amount_cents, checkout_channel FROM orders WHERE id = ?')
      .get(orderId) as { amount_cents: number; checkout_channel: string } | undefined;
    if (!order) throw new BusinessRuleError('订单不存在。');
    if (order.checkout_channel !== 'manual-transfer') {
      throw new BusinessRuleError('自动支付订单只能由支付平台回调确认到账。');
    }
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
             o.created_at, o.payment_expires_at,
             o.product_name_snapshot AS product_name, o.checkout_channel
      FROM orders o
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
      checkout_channel: string;
    } | undefined;
    if (order?.payment_expires_at && Date.parse(order.payment_expires_at) <= Date.now()) {
      throw new BusinessRuleError('订单已超过支付有效期，请重新下单。');
    }
    if (!order) throw new BusinessRuleError('订单不存在。');
    if (order.payment_status !== 'pending') throw new BusinessRuleError('只有待支付订单可以发起付款。');
    if (order.checkout_channel !== 'wechat-native') {
      throw new BusinessRuleError('该订单使用人工收款渠道，不能创建微信支付二维码。');
    }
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
      if (user?.role !== 'admin') this.requireActiveOperationsAccess(userId);
      ensureWallet(this.database, userId);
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

  requireActiveOperationsAccess(userId: string) {
    const access = this.database.prepare(`
      SELECT expires_at, operations_access
      FROM user_entitlements WHERE user_id = ?
    `).get(userId) as { expires_at: string | null; operations_access: number } | undefined;
    if (!access?.operations_access
      || (access.expires_at !== null && Date.parse(access.expires_at) <= Date.now())) {
      throw new BusinessRuleError('需要有效的运营工作台会员。');
    }
  }

  aiConfiguration(adminId?: string) {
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
      WHERE m.catalog_visible = 1
      ORDER BY p.sort_order, m.capability, m.display_name
    `).all() as unknown as Array<Record<string, unknown>>).map((model) => ({
      ...model,
      pricing_dimensions: JSON.parse(String(model.pricing_dimensions_json || '{}')),
    }));
    return {
      settings,
      providers,
      models,
      personal: adminId
        ? this.adminAiConfiguration(adminId)
        : { providers: [], routes: [], models: [], bindings: [] },
    };
  }

  publicAiCatalog(adminId?: string) {
    const settings = this.database.prepare(`
      SELECT enabled, text_enabled, image_enabled, video_enabled, audio_enabled,
             points_per_cny, updated_at
      FROM ai_platform_settings WHERE id = 'global'
    `).get();
    const models = this.database.prepare(`
      SELECT m.id, m.display_name, m.model_id, m.capability, m.billing_unit,
             m.retail_price_fen, m.points_cost, m.pricing_dimensions_json,
             m.enabled
      FROM ai_models m JOIN ai_providers p ON p.id = m.provider_id
      WHERE m.catalog_visible = 1
        AND ((m.enabled = 1 AND p.enabled = 1)
          OR (? IS NOT NULL AND m.capability = 'image'))
      ORDER BY m.capability, m.display_name
    `).all(adminId ?? null);
    return {
      settings,
      models,
      runtime: adminId ? this.adminAiRuntimeCatalog(adminId) : undefined,
    };
  }

  quoteSkillRun(options: {
    userId: string;
    referenceKey: string;
    items: SkillRunQuoteItemInput[];
  }) {
    const referenceKey = options.referenceKey.trim().slice(0, 180);
    if (!referenceKey) throw new BusinessRuleError('报价请求标识不能为空。');
    if (!Array.isArray(options.items) || !options.items.length || options.items.length > 100) {
      throw new BusinessRuleError('一次报价必须包含 1 至 100 个计费项目。');
    }
    const duplicateKeys = new Set<string>();
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const existing = this.database.prepare(`
        SELECT id FROM skill_runs WHERE user_id = ? AND reference_key = ?
      `).get(options.userId, referenceKey) as { id: string } | undefined;
      if (existing) {
        const result = this.skillRunForUser(existing.id, options.userId);
        this.database.exec('COMMIT');
        return result;
      }
      const user = this.database.prepare('SELECT role FROM users WHERE id = ?')
        .get(options.userId) as { role: UserRole } | undefined;
      if (!user) throw new BusinessRuleError('用户不存在。');
      if (user.role !== 'admin') this.requireActiveOperationsAccess(options.userId);
      const settings = this.database.prepare(`SELECT * FROM ai_platform_settings WHERE id = 'global'`)
        .get() as Record<string, number>;
      const timestamp = nowIso();
      const runId = randomUUID();
      const quotedItems = options.items.map((input, index) => {
        const itemKey = input.itemKey.trim().slice(0, 100);
        if (!itemKey || duplicateKeys.has(itemKey)) throw new BusinessRuleError('报价项目标识不能为空且不能重复。');
        duplicateKeys.add(itemKey);
        const units = Math.max(1, Math.min(1_000_000, Math.trunc(Number(input.units) || 1)));
        if (input.providerMode !== 'platform') {
          throw new BusinessRuleError('运营工作台报价只支持平台托管模型。');
        }
        if (!settings.enabled) throw new BusinessRuleError('平台 AI 服务当前已关闭。');
        const requestedModel = input.requestedModel?.trim() ?? '';
        const endpointPath = input.endpointPath?.replace(/^\/+|v1\//g, '') ?? '';
        if (!requestedModel || !endpointPath) throw new BusinessRuleError('平台计费项目必须指定模型和接口路径。');
        const model = this.resolveRuntimeModel(requestedModel, endpointPath, options.userId);
        const adminRuntimeProvider = user.role === 'admin'
          ? this.adminAiRuntimeProvider(options.userId, model.capability, model.id, model.model_id)
          : undefined;
        const settingName = capabilitySettingName(model.capability);
        if (!settings[settingName]) throw new BusinessRuleError(`平台${model.capability}模型服务当前已关闭。`);
        if (!model.model_enabled || (!adminRuntimeProvider && !model.provider_enabled)) throw new BusinessRuleError(`${model.display_name} 当前已停用。`);
        if (model.protocol !== 'local-process' && !(adminRuntimeProvider?.base_url || model.base_url)) {
          throw new BusinessRuleError(`${model.display_name} 的服务地址尚未配置。`);
        }
        const points = pointsForModel(model, units, {
          inputTokens: input.inputTokens,
          outputTokens: input.maxOutputTokens,
          units: input.characters ?? units,
        });
        return {
          id: randomUUID(),
          itemKey,
          chargeCategory: input.chargeCategory,
          providerMode: input.providerMode,
          modelDatabaseId: model.id,
          requestedModel,
          endpointPath,
          units,
          points,
          snapshot: {
            itemIndex: index,
            providerMode: 'platform',
            modelDatabaseId: model.id,
            modelId: model.model_id,
            modelVersion: model.version,
            displayName: model.display_name,
            capability: model.capability,
            billingUnit: model.billing_unit,
            units,
            upstreamCostMicros: model.upstream_cost_micros,
            upstreamCurrency: model.upstream_currency,
            retailPriceFen: model.retail_price_fen,
            points,
            pointsCost: model.points_cost,
            pricingDimensions: parsePricingDimensions(model.pricing_dimensions_json),
            inputPointsPerMillion: model.input_points_per_million,
            outputPointsPerMillion: model.output_points_per_million,
          },
        };
      });
      const totalPoints = quotedItems.reduce((sum, item) => sum + item.points, 0);
      const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
      const quoteSnapshot = {
        pointsPerCny: settings.points_per_cny,
        items: quotedItems.map((item) => ({
          itemKey: item.itemKey,
          chargeCategory: item.chargeCategory,
          providerMode: item.providerMode,
          points: item.points,
        })),
      };
      this.database.prepare(`
        INSERT INTO skill_runs (
          id, user_id, reference_key, status, quoted_points, quote_snapshot_json,
          expires_at, created_at, updated_at
        ) VALUES (?, ?, ?, 'quoted', ?, ?, ?, ?, ?)
      `).run(runId, options.userId, referenceKey, totalPoints, JSON.stringify(quoteSnapshot), expiresAt, timestamp, timestamp);
      const insertItem = this.database.prepare(`
        INSERT INTO skill_run_items (
          id, skill_run_id, item_key, charge_category, provider_mode, model_id,
          requested_model, endpoint_path, request_units, quoted_points, status,
          pricing_snapshot_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'quoted', ?, ?, ?)
      `);
      for (const item of quotedItems) {
        insertItem.run(
          item.id, runId, item.itemKey, item.chargeCategory, item.providerMode,
          item.modelDatabaseId, item.requestedModel, item.endpointPath, item.units,
          item.points, JSON.stringify(item.snapshot), timestamp, timestamp,
        );
      }
      audit(this.database, options.userId, 'skill-run.quoted', 'skill-run', runId, { totalPoints, itemCount: quotedItems.length });
      const result = this.skillRunForUser(runId, options.userId);
      this.database.exec('COMMIT');
      return result;
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  skillRunForUser(runId: string, userId: string) {
    const run = this.database.prepare(`SELECT * FROM skill_runs WHERE id = ? AND user_id = ?`)
      .get(runId, userId) as Record<string, unknown> | undefined;
    if (!run) return undefined;
    const items = this.database.prepare(`
      SELECT * FROM skill_run_items WHERE skill_run_id = ? ORDER BY created_at, item_key
    `).all(runId) as unknown as Array<Record<string, unknown>>;
    return {
      ...run,
      quote_snapshot: parsePricingDimensions(String(run.quote_snapshot_json ?? '{}')),
      items: items.map((item) => ({
        ...item,
        pricing_snapshot: parsePricingDimensions(String(item.pricing_snapshot_json ?? '{}')),
      })),
    };
  }

  listSkillRunsForUser(userId: string, limit = 100) {
    const safeLimit = Math.max(1, Math.min(200, Math.trunc(limit)));
    return this.database.prepare(`
      SELECT id, reference_key, status, quoted_points, reserved_points, charged_points,
             refunded_points, expires_at, created_at, updated_at, completed_at
      FROM skill_runs WHERE user_id = ? ORDER BY created_at DESC LIMIT ?
    `).all(userId, safeLimit);
  }

  reserveSkillRun(runId: string, userId: string) {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const run = this.database.prepare(`SELECT * FROM skill_runs WHERE id = ? AND user_id = ?`)
        .get(runId, userId) as Record<string, unknown> | undefined;
      if (!run) throw new BusinessRuleError('Skill 运行记录不存在。');
      if (run.status === 'reserved' || run.status === 'running') {
        const result = this.skillRunForUser(runId, userId);
        this.database.exec('COMMIT');
        return result;
      }
      if (run.status !== 'quoted') throw new BusinessRuleError('该报价不能再次预扣积分。');
      const timestamp = nowIso();
      if (String(run.expires_at) <= timestamp) {
        this.database.prepare(`UPDATE skill_runs SET status = 'expired', updated_at = ? WHERE id = ?`)
          .run(timestamp, runId);
        throw new BusinessRuleError('报价已过期，请重新获取报价。');
      }
      const points = Number(run.quoted_points);
      if (points > 0) {
        deductPoints(this.database, {
          userId,
          amount: points,
          transactionKind: 'reserve',
          referenceKey: `skill-run:${runId}:reserve`,
          note: 'Skill 任务总额预扣积分',
          skillRunId: runId,
        });
      }
      this.database.prepare(`
        UPDATE skill_runs SET status = 'running', reserved_points = ?, updated_at = ? WHERE id = ?
      `).run(points, timestamp, runId);
      audit(this.database, userId, 'skill-run.reserved', 'skill-run', runId, { points });
      const result = this.skillRunForUser(runId, userId);
      this.database.exec('COMMIT');
      return result;
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  completeCustomSkillRunItem(runId: string, itemKey: string, userId: string, success: boolean, error = '') {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const item = this.database.prepare(`
        SELECT i.*, r.user_id, r.status AS run_status
        FROM skill_run_items i JOIN skill_runs r ON r.id = i.skill_run_id
        WHERE i.skill_run_id = ? AND i.item_key = ? AND r.user_id = ?
      `).get(runId, itemKey, userId) as Record<string, unknown> | undefined;
      if (!item) throw new BusinessRuleError('Skill 计费项目不存在。');
      if (item.provider_mode !== 'custom') throw new BusinessRuleError('平台模型项目由系统自动结算。');
      if (item.run_status !== 'running') throw new BusinessRuleError('Skill 任务当前不能结算。');
      if (!['succeeded', 'failed', 'cancelled'].includes(String(item.status))) {
        this.database.prepare(`
          UPDATE skill_run_items SET status = ?, charged_points = 0, error = ?, updated_at = ?
          WHERE id = ?
        `).run(success ? 'succeeded' : 'failed', success ? null : error.slice(0, 1000), nowIso(), String(item.id));
      }
      this.finalizeSkillRunIfComplete(runId);
      const result = this.skillRunForUser(runId, userId);
      this.database.exec('COMMIT');
      return result;
    } catch (settlementError) {
      this.database.exec('ROLLBACK');
      throw settlementError;
    }
  }

  cancelSkillRun(runId: string, userId: string) {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const run = this.database.prepare(`SELECT * FROM skill_runs WHERE id = ? AND user_id = ?`)
        .get(runId, userId) as Record<string, unknown> | undefined;
      if (!run) throw new BusinessRuleError('Skill 运行记录不存在。');
      if (['succeeded', 'partially_succeeded', 'failed', 'cancelled', 'expired'].includes(String(run.status))) {
        const result = this.skillRunForUser(runId, userId);
        this.database.exec('COMMIT');
        return result;
      }
      const timestamp = nowIso();
      this.database.prepare(`
        UPDATE ai_jobs SET status = 'cancelled', charged_points = 0, error = ?, updated_at = ?
        WHERE skill_run_id = ? AND status IN ('quoted', 'reserved', 'running')
      `).run('用户取消了 Skill 任务。', timestamp, runId);
      this.database.prepare(`
        UPDATE skill_run_items SET status = 'cancelled', charged_points = 0, error = ?, updated_at = ?
        WHERE skill_run_id = ? AND status IN ('quoted', 'running')
      `).run('用户取消了 Skill 任务。', timestamp, runId);
      const refundable = Number(run.reserved_points) - Number(run.refunded_points);
      const refunded = restoreSkillRunReservedAmount(this.database, runId, refundable, 'Skill 任务取消，退还未结算积分。', 'cancel-refund');
      this.database.prepare(`
        UPDATE skill_runs SET status = 'cancelled', charged_points = 0,
          refunded_points = refunded_points + ?, updated_at = ?, completed_at = ? WHERE id = ?
      `).run(0, timestamp, timestamp, runId);
      audit(this.database, userId, 'skill-run.cancelled', 'skill-run', runId, { refunded });
      const result = this.skillRunForUser(runId, userId);
      this.database.exec('COMMIT');
      return result;
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  private finalizeSkillRunIfComplete(runId: string) {
    const run = this.database.prepare(`SELECT * FROM skill_runs WHERE id = ?`)
      .get(runId) as Record<string, unknown> | undefined;
    if (!run || ['succeeded', 'partially_succeeded', 'failed', 'cancelled', 'expired'].includes(String(run.status))) return;
    const items = this.database.prepare(`SELECT status, charged_points FROM skill_run_items WHERE skill_run_id = ?`)
      .all(runId) as unknown as Array<{ status: string; charged_points: number }>;
    if (!items.length || items.some((item) => !['succeeded', 'failed', 'cancelled'].includes(item.status))) return;
    const chargedPoints = items.reduce((sum, item) => sum + item.charged_points, 0);
    const succeededCount = items.filter((item) => item.status === 'succeeded').length;
    const refundable = Math.max(0, Number(run.reserved_points) - Number(run.refunded_points) - chargedPoints);
    const refunded = restoreSkillRunReservedAmount(this.database, runId, refundable, 'Skill 任务按实际结果结算，退还未使用积分。', 'settlement-refund');
    const status = succeededCount === items.length
      ? 'succeeded'
      : succeededCount > 0
        ? 'partially_succeeded'
        : 'failed';
    const timestamp = nowIso();
    this.database.prepare(`
      UPDATE skill_runs SET status = ?, charged_points = ?, updated_at = ?, completed_at = ? WHERE id = ?
    `).run(status, chargedPoints, timestamp, timestamp, runId);
    audit(this.database, String(run.user_id), 'skill-run.settled', 'skill-run', runId, { chargedPoints, refunded, status });
  }

  userAiProviders(userId: string) {
    return this.database.prepare(`
      SELECT id, name, protocol, base_url, model_id, capability, endpoint_path,
             enabled, timeout_ms, encrypted_api_key IS NOT NULL AS has_api_key,
             created_at, updated_at
      FROM user_ai_providers WHERE user_id = ? ORDER BY created_at, name
    `).all(userId);
  }

  createUserAiProvider(
    userId: string,
    input: Record<string, unknown>,
    encryptedApiKey: string,
  ) {
    const name = typeof input.name === 'string' ? input.name.trim().slice(0, 80) : '';
    const baseUrl = typeof input.baseUrl === 'string' ? input.baseUrl.trim().replace(/\/+$/, '') : '';
    const modelId = typeof input.modelId === 'string' ? input.modelId.trim().slice(0, 160) : '';
    const capability = String(input.capability ?? 'image') as AiCapability;
    const endpointPath = typeof input.endpointPath === 'string'
      ? input.endpointPath.replace(/^\/+|v1\//g, '')
      : '';
    const timeoutMs = Number(input.timeoutMs ?? 180_000);
    const capabilities = new Set<AiCapability>(['text', 'image', 'video', 'audio', 'multimodal']);
    const endpoints = new Set(['chat/completions', 'images/generations', 'images/edits', 'videos/generations', 'audio/speech']);
    if (!name || !baseUrl || !modelId || !endpointPath || !encryptedApiKey) {
      throw new BusinessRuleError('名称、服务地址、API Key、模型 ID 和接口路径不能为空。');
    }
    if (!providerUrlIsAllowed(baseUrl)) throw new BusinessRuleError('服务地址必须使用 HTTPS；本地测试只允许 localhost 的 HTTP 地址。');
    if (!capabilities.has(capability) || !endpoints.has(endpointPath)) throw new BusinessRuleError('模型能力或接口路径无效。');
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 600_000) throw new BusinessRuleError('超时时间必须在 1 至 600 秒之间。');
    const id = randomUUID();
    const timestamp = nowIso();
    this.database.prepare(`
      INSERT INTO user_ai_providers (
        id, user_id, name, protocol, base_url, encrypted_api_key, model_id,
        capability, endpoint_path, enabled, timeout_ms, created_at, updated_at
      ) VALUES (?, ?, ?, 'openai-compatible', ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, userId, name, baseUrl, encryptedApiKey, modelId, capability,
      endpointPath, input.enabled === false ? 0 : 1, timeoutMs, timestamp, timestamp,
    );
    audit(this.database, userId, 'user-ai-provider.created', 'user-ai-provider', id, { name, baseUrl, modelId, capability });
    return this.userAiProviders(userId).find((provider) => (provider as Record<string, unknown>).id === id);
  }

  updateUserAiProvider(
    userId: string,
    providerId: string,
    patch: Record<string, unknown>,
    encryptedApiKey?: string,
  ) {
    const current = this.database.prepare(`SELECT * FROM user_ai_providers WHERE id = ? AND user_id = ?`)
      .get(providerId, userId) as Record<string, unknown> | undefined;
    if (!current) throw new BusinessRuleError('自定义中转不存在。');
    const name = typeof patch.name === 'string' && patch.name.trim() ? patch.name.trim().slice(0, 80) : String(current.name);
    const baseUrl = typeof patch.baseUrl === 'string' ? patch.baseUrl.trim().replace(/\/+$/, '') : String(current.base_url);
    const modelId = typeof patch.modelId === 'string' && patch.modelId.trim() ? patch.modelId.trim().slice(0, 160) : String(current.model_id);
    const capability = (typeof patch.capability === 'string' ? patch.capability : current.capability) as AiCapability;
    const endpointPath = typeof patch.endpointPath === 'string'
      ? patch.endpointPath.replace(/^\/+|v1\//g, '')
      : String(current.endpoint_path);
    const timeoutMs = 'timeoutMs' in patch ? Number(patch.timeoutMs) : Number(current.timeout_ms);
    const capabilities = new Set<AiCapability>(['text', 'image', 'video', 'audio', 'multimodal']);
    const endpoints = new Set(['chat/completions', 'images/generations', 'images/edits', 'videos/generations', 'audio/speech']);
    if (!providerUrlIsAllowed(baseUrl)) throw new BusinessRuleError('服务地址必须使用 HTTPS；本地测试只允许 localhost 的 HTTP 地址。');
    if (!capabilities.has(capability) || !endpoints.has(endpointPath)) throw new BusinessRuleError('模型能力或接口路径无效。');
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 600_000) throw new BusinessRuleError('超时时间必须在 1 至 600 秒之间。');
    const enabled = 'enabled' in patch ? patch.enabled === true : Boolean(current.enabled);
    this.database.prepare(`
      UPDATE user_ai_providers SET name = ?, base_url = ?, encrypted_api_key = COALESCE(?, encrypted_api_key),
        model_id = ?, capability = ?, endpoint_path = ?, enabled = ?, timeout_ms = ?, updated_at = ?
      WHERE id = ? AND user_id = ?
    `).run(
      name, baseUrl, encryptedApiKey ?? null, modelId, capability, endpointPath,
      enabled ? 1 : 0, timeoutMs, nowIso(), providerId, userId,
    );
    audit(this.database, userId, 'user-ai-provider.updated', 'user-ai-provider', providerId, { name, baseUrl, modelId, capability, enabled });
    return this.userAiProviders(userId).find((provider) => (provider as Record<string, unknown>).id === providerId);
  }

  deleteUserAiProvider(userId: string, providerId: string) {
    const result = this.database.prepare(`DELETE FROM user_ai_providers WHERE id = ? AND user_id = ?`)
      .run(providerId, userId);
    if (!result.changes) throw new BusinessRuleError('自定义中转不存在。');
    audit(this.database, userId, 'user-ai-provider.deleted', 'user-ai-provider', providerId);
  }

  userAiProviderCredential(userId: string, providerId: string) {
    const provider = this.database.prepare(`
      SELECT * FROM user_ai_providers WHERE id = ? AND user_id = ? AND enabled = 1
    `).get(providerId, userId) as Record<string, unknown> | undefined;
    if (!provider) throw new BusinessRuleError('自定义中转不存在或已停用。');
    return provider;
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
    const targetMarginBps = 'targetMarginBps' in patch ? Number(patch.targetMarginBps) : current.target_margin_bps;
    const costBufferBps = 'costBufferBps' in patch ? Number(patch.costBufferBps) : current.cost_buffer_bps;
    const fixedOverheadFen = 'fixedOverheadFen' in patch ? Number(patch.fixedOverheadFen) : current.fixed_overhead_fen;
    if (!Number.isInteger(targetMarginBps) || targetMarginBps < 0 || targetMarginBps >= 10_000) {
      throw new BusinessRuleError('目标毛利率必须在 0% 至 99.99% 之间。');
    }
    if (!Number.isInteger(costBufferBps) || costBufferBps < 0 || costBufferBps > 100_000) {
      throw new BusinessRuleError('成本缓冲比例必须是有效的非负整数。');
    }
    if (!Number.isInteger(fixedOverheadFen) || fixedOverheadFen < 0 || fixedOverheadFen > 1_000_000) {
      throw new BusinessRuleError('固定调用开销必须是有效的非负整数。');
    }
    this.database.prepare(`
      UPDATE ai_platform_settings SET enabled = ?, text_enabled = ?, image_enabled = ?,
        video_enabled = ?, audio_enabled = ?, points_per_cny = ?, target_margin_bps = ?,
        cost_buffer_bps = ?, fixed_overhead_fen = ?, enforce_margin = ?, updated_by = ?, updated_at = ?
      WHERE id = 'global'
    `).run(
      booleanField('enabled', 'enabled'),
      booleanField('textEnabled', 'text_enabled'),
      booleanField('imageEnabled', 'image_enabled'),
      booleanField('videoEnabled', 'video_enabled'),
      booleanField('audioEnabled', 'audio_enabled'),
      pointsPerCny,
      targetMarginBps,
      costBufferBps,
      fixedOverheadFen,
      booleanField('enforceMargin', 'enforce_margin'),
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
    this.database.prepare(`
      DELETE FROM admin_ai_routes WHERE provider_scope = 'shared' AND provider_id = ?
    `).run(providerId);
    this.database.prepare(`
      UPDATE admin_ai_routes
      SET backup_provider_scope = NULL, backup_provider_id = NULL, backup_upstream_model_id = NULL
      WHERE backup_provider_scope = 'shared' AND backup_provider_id = ?
    `).run(providerId);
    this.database.prepare(`
      DELETE FROM admin_ai_model_bindings WHERE provider_scope = 'shared' AND provider_id = ?
    `).run(providerId);
    this.database.prepare(`
      UPDATE admin_ai_model_bindings
      SET backup_provider_scope = NULL, backup_provider_id = NULL, backup_upstream_model_id = NULL
      WHERE backup_provider_scope = 'shared' AND backup_provider_id = ?
    `).run(providerId);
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

  syncAiProviderCatalogModels(providerId: string, models: AdminAiDiscoveredModelInput[], adminId: string) {
    const provider = this.database.prepare('SELECT id FROM ai_providers WHERE id = ?')
      .get(providerId) as { id: string } | undefined;
    if (!provider) throw new BusinessRuleError('AI 服务商不存在。');
    const capabilities = new Set<AiCapability>(['text', 'image', 'video', 'audio', 'multimodal']);
    const normalizedByKey = new Map<string, {
      modelId: string;
      displayName: string;
      capability: AiCapability;
      endpointPath: string;
      billingUnit: string;
    }>();
    for (const model of models) {
      const modelId = model.modelId.trim().slice(0, 240);
      if (!modelId) continue;
      const displayName = (model.displayName?.trim() || modelId).slice(0, 240);
      const modelCapabilities = Array.from(new Set((model.capabilities ?? []).filter((capability): capability is AiCapability => (
        capabilities.has(capability as AiCapability)
      ))));
      for (const capability of modelCapabilities.length ? modelCapabilities : ['text' as AiCapability]) {
        const endpointPath = catalogEndpointForCapability(capability);
        normalizedByKey.set(`${modelId}\u0000${endpointPath}`, {
          modelId,
          displayName,
          capability,
          endpointPath,
          billingUnit: catalogBillingUnitForCapability(capability),
        });
      }
    }
    const normalized = Array.from(normalizedByKey.values()).slice(0, 2_000);
    if (!normalized.length) throw new BusinessRuleError('服务商没有返回可用模型。');
    const currentKeys = new Set(normalized.map((model) => `${model.modelId}\u0000${model.endpointPath}`));
    const currentModelIds = new Set(normalized.map((model) => model.modelId));
    const timestamp = nowIso();
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const existing = this.database.prepare(`
        SELECT id, model_id, endpoint_path, catalog_visible
        FROM ai_models WHERE provider_id = ?
      `).all(providerId) as Array<{
        id: string;
        model_id: string;
        endpoint_path: string;
        catalog_visible: number;
      }>;
      const staleModels = existing.filter((model) => (
        Boolean(model.catalog_visible) && !currentKeys.has(`${model.model_id}\u0000${model.endpoint_path}`)
      ));
      const staleUpstreamModelIds = new Set(staleModels
        .filter((model) => !currentModelIds.has(model.model_id))
        .map((model) => model.model_id));
      const deletePrimaryBindings = this.database.prepare(`
        DELETE FROM admin_ai_model_bindings
        WHERE provider_scope = 'shared' AND provider_id = ? AND upstream_model_id = ?
      `);
      const clearBackupBindings = this.database.prepare(`
        UPDATE admin_ai_model_bindings
        SET backup_provider_scope = NULL, backup_provider_id = NULL, backup_upstream_model_id = NULL
        WHERE backup_provider_scope = 'shared' AND backup_provider_id = ? AND backup_upstream_model_id = ?
      `);
      const disablePrimaryRoutes = this.database.prepare(`
        UPDATE admin_ai_routes SET upstream_model_id = NULL, enabled = 0, updated_at = ?
        WHERE provider_scope = 'shared' AND provider_id = ? AND upstream_model_id = ?
      `);
      const clearBackupRoutes = this.database.prepare(`
        UPDATE admin_ai_routes
        SET backup_provider_scope = NULL, backup_provider_id = NULL, backup_upstream_model_id = NULL, updated_at = ?
        WHERE backup_provider_scope = 'shared' AND backup_provider_id = ? AND backup_upstream_model_id = ?
      `);
      for (const upstreamModelId of staleUpstreamModelIds) {
        deletePrimaryBindings.run(providerId, upstreamModelId);
        clearBackupBindings.run(providerId, upstreamModelId);
        disablePrimaryRoutes.run(timestamp, providerId, upstreamModelId);
        clearBackupRoutes.run(timestamp, providerId, upstreamModelId);
      }

      const deleteCatalogBindings = this.database.prepare(`
        DELETE FROM admin_ai_model_bindings WHERE catalog_model_id = ?
      `);
      const referenced = this.database.prepare(`
        SELECT CASE WHEN
          EXISTS(SELECT 1 FROM ai_jobs WHERE model_id = ?)
          OR EXISTS(SELECT 1 FROM skill_run_items WHERE model_id = ?)
        THEN 1 ELSE 0 END AS referenced
      `);
      const retire = this.database.prepare(`
        UPDATE ai_models SET catalog_visible = 0, enabled = 0, updated_at = ? WHERE id = ?
      `);
      const remove = this.database.prepare('DELETE FROM ai_models WHERE id = ?');
      let removedCount = 0;
      let retiredCount = 0;
      for (const model of staleModels) {
        deleteCatalogBindings.run(model.id);
        const usage = referenced.get(model.id, model.id) as { referenced: number };
        if (usage.referenced) {
          retire.run(timestamp, model.id);
          retiredCount += 1;
        } else {
          remove.run(model.id);
          removedCount += 1;
        }
      }

      const upsert = this.database.prepare(`
        INSERT INTO ai_models (
          id, provider_id, display_name, model_id, capability, endpoint_path,
          billing_unit, upstream_cost_micros, upstream_currency, retail_price_fen,
          minimum_retail_price_fen, points_cost, input_points_per_million, output_points_per_million,
          pricing_dimensions_json, enabled, catalog_visible, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'CNY', 0, 0, 0, 0, 0, '{}', 0, 1, ?, ?)
        ON CONFLICT(provider_id, model_id, endpoint_path) DO UPDATE SET
          catalog_visible = 1,
          updated_at = excluded.updated_at
      `);
      for (const model of normalized) {
        upsert.run(
          `model-${randomUUID()}`,
          providerId,
          model.displayName,
          model.modelId,
          model.capability,
          model.endpointPath,
          model.billingUnit,
          timestamp,
          timestamp,
        );
      }
      audit(this.database, adminId, 'ai.provider.models-synced', 'ai-provider', providerId, {
        count: normalized.length,
        removedCount,
        retiredCount,
      });
      this.database.exec('COMMIT');
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
    return this.aiConfiguration().models.filter((model) => (
      String((model as Record<string, unknown>).provider_id) === providerId
    ));
  }

  adminAiConfiguration(adminId: string) {
    const providers = (this.database.prepare(`
      SELECT id, name, protocol, base_url, capabilities_json, enabled, timeout_ms,
             max_concurrency, encrypted_api_key IS NOT NULL AS has_api_key, created_at, updated_at
      FROM admin_ai_providers WHERE admin_user_id = ? ORDER BY created_at, name
    `).all(adminId) as unknown as Array<Record<string, unknown>>).map((provider) => ({
      ...provider,
      capabilities: JSON.parse(String(provider.capabilities_json || '[]')),
    }));
    const routes = this.database.prepare(`
      SELECT r.capability, r.provider_scope, r.provider_id, r.upstream_model_id,
             r.enabled, r.updated_at, COALESCE(ap.name, sp.name) AS provider_name,
             r.backup_provider_scope, r.backup_provider_id, r.backup_upstream_model_id,
             COALESCE(abp.name, sbp.name) AS backup_provider_name
      FROM admin_ai_routes r
      LEFT JOIN admin_ai_providers ap
        ON r.provider_scope = 'admin' AND ap.id = r.provider_id AND ap.admin_user_id = r.admin_user_id
      LEFT JOIN ai_providers sp ON r.provider_scope = 'shared' AND sp.id = r.provider_id
      LEFT JOIN admin_ai_providers abp
        ON r.backup_provider_scope = 'admin' AND abp.id = r.backup_provider_id
          AND abp.admin_user_id = r.admin_user_id
      LEFT JOIN ai_providers sbp
        ON r.backup_provider_scope = 'shared' AND sbp.id = r.backup_provider_id
      WHERE r.admin_user_id = ? ORDER BY r.capability
    `).all(adminId);
    const models = (this.database.prepare(`
      SELECT pm.id, pm.provider_id, pm.model_id, pm.display_name, pm.capabilities_json,
             pm.source, pm.enabled, pm.synced_at, pm.created_at, pm.updated_at,
             p.name AS provider_name
      FROM admin_ai_provider_models pm
      JOIN admin_ai_providers p ON p.id = pm.provider_id
      WHERE p.admin_user_id = ?
      ORDER BY p.created_at, pm.display_name, pm.model_id
    `).all(adminId) as unknown as Array<Record<string, unknown>>).map((model) => ({
      ...model,
      capabilities: JSON.parse(String(model.capabilities_json || '[]')),
    }));
    const bindings = this.database.prepare(`
      SELECT b.catalog_model_id, b.provider_scope, b.provider_id, b.upstream_model_id,
             b.enabled, b.updated_at, b.request_protocol,
             COALESCE(ap.name, sp.name) AS provider_name,
             m.display_name AS catalog_display_name, m.model_id AS catalog_model_key, m.capability,
             b.backup_provider_scope, b.backup_provider_id, b.backup_upstream_model_id,
             COALESCE(abp.name, sbp.name) AS backup_provider_name
      FROM admin_ai_model_bindings b
      LEFT JOIN admin_ai_providers ap
        ON b.provider_scope = 'admin' AND ap.id = b.provider_id AND ap.admin_user_id = b.admin_user_id
      LEFT JOIN ai_providers sp ON b.provider_scope = 'shared' AND sp.id = b.provider_id
      JOIN ai_models m ON m.id = b.catalog_model_id
      LEFT JOIN admin_ai_providers abp
        ON b.backup_provider_scope = 'admin' AND abp.id = b.backup_provider_id
          AND abp.admin_user_id = b.admin_user_id
      LEFT JOIN ai_providers sbp
        ON b.backup_provider_scope = 'shared' AND sbp.id = b.backup_provider_id
      WHERE b.admin_user_id = ?
      ORDER BY m.capability, m.display_name
    `).all(adminId);
    return { providers, routes, models, bindings };
  }

  syncAdminAiProviderModels(providerId: string, models: AdminAiDiscoveredModelInput[], adminId: string) {
    const provider = this.database.prepare(`
      SELECT id FROM admin_ai_providers WHERE id = ? AND admin_user_id = ?
    `).get(providerId, adminId) as { id: string } | undefined;
    if (!provider) throw new BusinessRuleError('管理员专属中转不存在。');
    const normalizedById = new Map<string, {
      modelId: string;
      displayName: string;
      capabilities: string[];
    }>();
    for (const model of models) {
      const modelId = model.modelId.trim().slice(0, 240);
      if (!modelId) continue;
      normalizedById.set(modelId, {
        modelId,
        displayName: (model.displayName?.trim() || modelId).slice(0, 240),
        capabilities: Array.from(new Set((model.capabilities ?? []).filter((capability) => (
          ['text', 'image', 'video', 'audio', 'multimodal'].includes(capability)
        )))),
      });
    }
    const normalized = Array.from(normalizedById.values()).slice(0, 2_000);
    if (!normalized.length) throw new BusinessRuleError('中转站没有返回可用模型。');
    const timestamp = nowIso();
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const upsert = this.database.prepare(`
        INSERT INTO admin_ai_provider_models (
          id, provider_id, model_id, display_name, capabilities_json, source,
          enabled, synced_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'api', 1, ?, ?, ?)
        ON CONFLICT(provider_id, model_id) DO UPDATE SET
          display_name = excluded.display_name,
          capabilities_json = excluded.capabilities_json,
          source = 'api', enabled = 1, synced_at = excluded.synced_at,
          updated_at = excluded.updated_at
      `);
      for (const model of normalized) {
        upsert.run(
          `admin-model-${randomUUID()}`,
          providerId,
          model.modelId,
          model.displayName,
          JSON.stringify(model.capabilities),
          timestamp,
          timestamp,
          timestamp,
        );
      }
      audit(this.database, adminId, 'admin-ai-provider.models-synced', 'admin-ai-provider', providerId, {
        count: normalized.length,
      });
      this.database.exec('COMMIT');
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
    return this.adminAiConfiguration(adminId).models.filter((model) => (
      String((model as Record<string, unknown>).provider_id) === providerId
    ));
  }

  addAdminAiProviderModel(providerId: string, input: Record<string, unknown>, adminId: string) {
    const provider = this.database.prepare(`
      SELECT id, capabilities_json FROM admin_ai_providers WHERE id = ? AND admin_user_id = ?
    `).get(providerId, adminId) as { id: string; capabilities_json: string } | undefined;
    if (!provider) throw new BusinessRuleError('管理员专属中转不存在。');
    const modelId = typeof input.modelId === 'string' ? input.modelId.trim().slice(0, 240) : '';
    if (!modelId) throw new BusinessRuleError('模型 ID 不能为空。');
    const displayName = typeof input.displayName === 'string' && input.displayName.trim()
      ? input.displayName.trim().slice(0, 240)
      : modelId;
    const providerCapabilities = JSON.parse(provider.capabilities_json || '[]') as unknown;
    const capabilities = Array.isArray(input.capabilities)
      ? input.capabilities.filter((value): value is string => ['text', 'image', 'video', 'audio', 'multimodal'].includes(String(value)))
      : Array.isArray(providerCapabilities) ? providerCapabilities : [];
    const timestamp = nowIso();
    this.database.prepare(`
      INSERT INTO admin_ai_provider_models (
        id, provider_id, model_id, display_name, capabilities_json, source,
        enabled, synced_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'manual', 1, ?, ?, ?)
      ON CONFLICT(provider_id, model_id) DO UPDATE SET
        display_name = excluded.display_name,
        capabilities_json = excluded.capabilities_json,
        source = 'manual', enabled = 1, updated_at = excluded.updated_at
    `).run(
      `admin-model-${randomUUID()}`, providerId, modelId, displayName,
      JSON.stringify(capabilities), timestamp, timestamp, timestamp,
    );
    audit(this.database, adminId, 'admin-ai-provider.model-added', 'admin-ai-provider', providerId, { modelId });
    return this.adminAiConfiguration(adminId).models.find((model) => (
      String((model as Record<string, unknown>).provider_id) === providerId
      && String((model as Record<string, unknown>).model_id) === modelId
    ));
  }

  createAdminAiProvider(
    input: Record<string, unknown>,
    encryptedApiKey: string | undefined,
    adminId: string,
  ) {
    const name = typeof input.name === 'string' ? input.name.trim().slice(0, 80) : '';
    const baseUrl = typeof input.baseUrl === 'string' ? input.baseUrl.trim().replace(/\/+$/, '') : '';
    if (!name || !baseUrl || !encryptedApiKey) throw new BusinessRuleError('专属中转名称、服务地址和 API Key 不能为空。');
    if (!providerUrlIsAllowed(baseUrl)) throw new BusinessRuleError('服务地址必须使用 HTTPS；本地测试可使用 localhost。');
    const timeoutMs = Number(input.timeoutMs ?? 180_000);
    const maxConcurrency = Number(input.maxConcurrency ?? 4);
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 600_000) throw new BusinessRuleError('超时时间必须在 1 至 600 秒之间。');
    if (!Number.isInteger(maxConcurrency) || maxConcurrency < 1 || maxConcurrency > 100) throw new BusinessRuleError('并发限制必须在 1 至 100 之间。');
    const capabilities = Array.isArray(input.capabilities)
      ? input.capabilities.filter((value): value is string => ['text', 'image', 'video', 'audio'].includes(String(value)))
      : ['text', 'image'];
    if (!capabilities.length) throw new BusinessRuleError('至少选择一种专属中转能力。');
    const id = `admin-provider-${randomUUID()}`;
    const timestamp = nowIso();
    this.database.prepare(`
      INSERT INTO admin_ai_providers (
        id, admin_user_id, name, protocol, base_url, encrypted_api_key, capabilities_json,
        enabled, timeout_ms, max_concurrency, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, adminId, name, typeof input.protocol === 'string' ? input.protocol : 'openai-compatible',
      baseUrl, encryptedApiKey, JSON.stringify(capabilities), input.enabled === false ? 0 : 1,
      timeoutMs, maxConcurrency, timestamp, timestamp,
    );
    audit(this.database, adminId, 'admin-ai-provider.created', 'admin-ai-provider', id, { name, baseUrl, capabilities });
    return this.adminAiConfiguration(adminId).providers.find((provider) => String((provider as Record<string, unknown>).id) === id);
  }

  updateAdminAiProvider(
    providerId: string,
    patch: Record<string, unknown>,
    encryptedApiKey: string | undefined,
    adminId: string,
  ) {
    const current = this.database.prepare(`
      SELECT * FROM admin_ai_providers WHERE id = ? AND admin_user_id = ?
    `).get(providerId, adminId) as Record<string, unknown> | undefined;
    if (!current) throw new BusinessRuleError('管理员专属中转不存在。');
    const name = typeof patch.name === 'string' && patch.name.trim() ? patch.name.trim().slice(0, 80) : String(current.name);
    const baseUrl = typeof patch.baseUrl === 'string' ? patch.baseUrl.trim().replace(/\/+$/, '') : String(current.base_url);
    if (!providerUrlIsAllowed(baseUrl)) throw new BusinessRuleError('服务地址必须使用 HTTPS；本地测试可使用 localhost。');
    const timeoutMs = 'timeoutMs' in patch ? Number(patch.timeoutMs) : Number(current.timeout_ms);
    const maxConcurrency = 'maxConcurrency' in patch ? Number(patch.maxConcurrency) : Number(current.max_concurrency);
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 600_000) throw new BusinessRuleError('超时时间必须在 1 至 600 秒之间。');
    if (!Number.isInteger(maxConcurrency) || maxConcurrency < 1 || maxConcurrency > 100) throw new BusinessRuleError('并发限制必须在 1 至 100 之间。');
    const capabilities = Array.isArray(patch.capabilities)
      ? patch.capabilities.filter((value): value is string => ['text', 'image', 'video', 'audio'].includes(String(value)))
      : JSON.parse(String(current.capabilities_json || '[]'));
    if (!capabilities.length) throw new BusinessRuleError('至少选择一种专属中转能力。');
    const enabled = 'enabled' in patch ? patch.enabled === true : Boolean(current.enabled);
    this.database.prepare(`
      UPDATE admin_ai_providers SET name = ?, base_url = ?, encrypted_api_key = COALESCE(?, encrypted_api_key),
        capabilities_json = ?, enabled = ?, timeout_ms = ?, max_concurrency = ?, updated_at = ?
      WHERE id = ? AND admin_user_id = ?
    `).run(
      name, baseUrl, encryptedApiKey ?? null, JSON.stringify(capabilities), enabled ? 1 : 0,
      timeoutMs, maxConcurrency, nowIso(), providerId, adminId,
    );
    audit(this.database, adminId, 'admin-ai-provider.updated', 'admin-ai-provider', providerId, {
      name, baseUrl, capabilities, enabled, apiKeyUpdated: Boolean(encryptedApiKey),
    });
    return this.adminAiConfiguration(adminId).providers.find((provider) => String((provider as Record<string, unknown>).id) === providerId);
  }

  deleteAdminAiProvider(providerId: string, adminId: string) {
    this.database.prepare(`
      DELETE FROM admin_ai_routes
      WHERE admin_user_id = ? AND provider_scope = 'admin' AND provider_id = ?
    `).run(adminId, providerId);
    this.database.prepare(`
      UPDATE admin_ai_routes
      SET backup_provider_scope = NULL, backup_provider_id = NULL, backup_upstream_model_id = NULL
      WHERE admin_user_id = ? AND backup_provider_scope = 'admin' AND backup_provider_id = ?
    `).run(adminId, providerId);
    this.database.prepare(`
      DELETE FROM admin_ai_model_bindings
      WHERE admin_user_id = ? AND provider_scope = 'admin' AND provider_id = ?
    `).run(adminId, providerId);
    this.database.prepare(`
      UPDATE admin_ai_model_bindings
      SET backup_provider_scope = NULL, backup_provider_id = NULL, backup_upstream_model_id = NULL
      WHERE admin_user_id = ? AND backup_provider_scope = 'admin' AND backup_provider_id = ?
    `).run(adminId, providerId);
    const result = this.database.prepare(`
      DELETE FROM admin_ai_providers WHERE id = ? AND admin_user_id = ?
    `).run(providerId, adminId);
    if (!result.changes) throw new BusinessRuleError('管理员专属中转不存在。');
    audit(this.database, adminId, 'admin-ai-provider.deleted', 'admin-ai-provider', providerId);
  }

  private aiRouteProviderForCapability(
    adminId: string,
    providerScope: AiRouteProviderScope,
    providerId: string,
    capability: string,
  ) {
    const provider = providerScope === 'shared'
      ? this.database.prepare(`
          SELECT id, capabilities_json FROM ai_providers
          WHERE id = ? AND enabled = 1
        `).get(providerId)
      : this.database.prepare(`
          SELECT id, capabilities_json FROM admin_ai_providers
          WHERE id = ? AND admin_user_id = ? AND enabled = 1
        `).get(providerId, adminId);
    if (!provider) {
      throw new BusinessRuleError(providerScope === 'shared'
        ? '平台共享服务商不存在或已停用。'
        : '管理员专属中转不存在或已停用。');
    }
    const typedProvider = provider as { id: string; capabilities_json: string };
    if (!providerSupportsCapability(typedProvider.capabilities_json, capability as AiCapability)) {
      throw new BusinessRuleError('该服务商未声明支持此模型类型。');
    }
    return typedProvider;
  }

  setAdminAiRoute(
    adminId: string,
    capability: string,
    providerId: string | null,
    enabled: boolean,
    upstreamModelId?: string | null,
    backupProviderId?: string | null,
    backupUpstreamModelId?: string | null,
    providerScopeInput?: unknown,
    backupProviderScopeInput?: unknown,
  ) {
    if (!['text', 'image', 'video', 'audio'].includes(capability)) {
      throw new BusinessRuleError('AI 路由能力类型无效。');
    }
    if (providerId) {
      const providerScope = normalizeAiRouteProviderScope(providerScopeInput);
      const backupProviderScope = backupProviderId
        ? normalizeAiRouteProviderScope(backupProviderScopeInput)
        : null;
      this.aiRouteProviderForCapability(adminId, providerScope, providerId, capability);
      if (backupProviderId && backupProviderScope) {
        if (backupProviderId === providerId && backupProviderScope === providerScope) {
          throw new BusinessRuleError('备用中转必须与主中转不同。');
        }
        this.aiRouteProviderForCapability(adminId, backupProviderScope, backupProviderId, capability);
      }
      this.database.prepare(`
        INSERT INTO admin_ai_routes (
          admin_user_id, capability, provider_scope, provider_id, upstream_model_id,
          backup_provider_scope, backup_provider_id, backup_upstream_model_id, enabled, updated_at
        ) VALUES (?, ?, ?, ?, NULLIF(?, ''), NULLIF(?, ''), NULLIF(?, ''), NULLIF(?, ''), ?, ?)
        ON CONFLICT(admin_user_id, capability) DO UPDATE SET
          provider_scope = excluded.provider_scope,
          provider_id = excluded.provider_id,
          upstream_model_id = excluded.upstream_model_id,
          backup_provider_scope = excluded.backup_provider_scope,
          backup_provider_id = excluded.backup_provider_id,
          backup_upstream_model_id = excluded.backup_upstream_model_id,
          enabled = excluded.enabled,
          updated_at = excluded.updated_at
      `).run(
        adminId,
        capability,
        providerScope,
        providerId,
        typeof upstreamModelId === 'string' ? upstreamModelId.trim().slice(0, 240) : '',
        backupProviderScope ?? '',
        backupProviderId ?? '',
        typeof backupUpstreamModelId === 'string' ? backupUpstreamModelId.trim().slice(0, 240) : '',
        enabled ? 1 : 0,
        nowIso(),
      );
    } else {
      this.database.prepare(`DELETE FROM admin_ai_routes WHERE admin_user_id = ? AND capability = ?`)
        .run(adminId, capability);
    }
    audit(this.database, adminId, 'admin-ai-route.updated', 'admin-ai-route', `${adminId}:${capability}`, {
      capability,
      providerScope: providerId ? normalizeAiRouteProviderScope(providerScopeInput) : null,
      providerId,
      enabled,
      upstreamModelId: upstreamModelId ?? null,
      backupProviderScope: backupProviderId ? normalizeAiRouteProviderScope(backupProviderScopeInput) : null,
      backupProviderId: backupProviderId ?? null,
      backupUpstreamModelId: backupUpstreamModelId ?? null,
    });
    return this.adminAiConfiguration(adminId).routes;
  }

  setAdminAiModelBinding(
    adminId: string,
    catalogModelId: string,
    providerId: string | null,
    upstreamModelId?: string | null,
    enabled = true,
    backupProviderId?: string | null,
    backupUpstreamModelId?: string | null,
    requestProtocol?: string | null,
    providerScopeInput?: unknown,
    backupProviderScopeInput?: unknown,
  ) {
    const catalogModel = this.database.prepare(`
      SELECT id, capability, model_id FROM ai_models WHERE id = ?
    `).get(catalogModelId) as { id: string; capability: AiCapability; model_id: string } | undefined;
    if (!catalogModel) throw new BusinessRuleError('运营模型不存在。');
    if (!providerId) {
      this.database.prepare(`
        DELETE FROM admin_ai_model_bindings WHERE admin_user_id = ? AND catalog_model_id = ?
      `).run(adminId, catalogModelId);
      audit(this.database, adminId, 'admin-ai-model-binding.deleted', 'ai-model', catalogModelId);
      return this.adminAiConfiguration(adminId).bindings;
    }
    const providerScope = normalizeAiRouteProviderScope(providerScopeInput);
    const backupProviderScope = backupProviderId
      ? normalizeAiRouteProviderScope(backupProviderScopeInput)
      : null;
    const requiredCapability = adminRouteCapability(catalogModel.capability);
    this.aiRouteProviderForCapability(adminId, providerScope, providerId, requiredCapability);
    if (backupProviderId && backupProviderScope) {
      if (backupProviderId === providerId && backupProviderScope === providerScope) {
        throw new BusinessRuleError('备用中转必须与主中转不同。');
      }
      this.aiRouteProviderForCapability(adminId, backupProviderScope, backupProviderId, requiredCapability);
    }
    const cleanModelId = typeof upstreamModelId === 'string' ? upstreamModelId.trim().slice(0, 240) : '';
    if (!cleanModelId) throw new BusinessRuleError('请选择或填写上游模型 ID。');
    const cleanRequestProtocol = normalizeImageRequestProtocol(requestProtocol, catalogModel.capability);
    const timestamp = nowIso();
    this.database.prepare(`
      INSERT INTO admin_ai_model_bindings (
        admin_user_id, catalog_model_id, provider_scope, provider_id, upstream_model_id,
        request_protocol, backup_provider_scope, backup_provider_id,
        backup_upstream_model_id, enabled, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, NULLIF(?, ''), NULLIF(?, ''), NULLIF(?, ''), ?, ?)
      ON CONFLICT(admin_user_id, catalog_model_id) DO UPDATE SET
        provider_scope = excluded.provider_scope,
        provider_id = excluded.provider_id,
        upstream_model_id = excluded.upstream_model_id,
        request_protocol = excluded.request_protocol,
        backup_provider_scope = excluded.backup_provider_scope,
        backup_provider_id = excluded.backup_provider_id,
        backup_upstream_model_id = excluded.backup_upstream_model_id,
        enabled = excluded.enabled,
        updated_at = excluded.updated_at
    `).run(
      adminId,
      catalogModelId,
      providerScope,
      providerId,
      cleanModelId,
      cleanRequestProtocol,
      backupProviderScope ?? '',
      backupProviderId ?? '',
      typeof backupUpstreamModelId === 'string' ? backupUpstreamModelId.trim().slice(0, 240) : '',
      enabled ? 1 : 0,
      timestamp,
    );
    audit(this.database, adminId, 'admin-ai-model-binding.updated', 'ai-model', catalogModelId, {
      providerScope,
      providerId,
      upstreamModelId: cleanModelId,
      requestProtocol: cleanRequestProtocol,
      backupProviderScope,
      backupProviderId: backupProviderId ?? null,
      backupUpstreamModelId: backupUpstreamModelId ?? null,
      enabled,
    });
    return this.adminAiConfiguration(adminId).bindings;
  }

  adminAiProviderCredential(providerId: string, adminId: string) {
    const provider = this.database.prepare(`
      SELECT id, name, protocol, base_url, encrypted_api_key, timeout_ms, max_concurrency
      FROM admin_ai_providers WHERE id = ? AND admin_user_id = ? AND enabled = 1
    `).get(providerId, adminId) as AdminAiProviderCredential | undefined;
    if (!provider) throw new BusinessRuleError('管理员专属中转不存在或已停用。');
    if (!provider.base_url || !provider.encrypted_api_key) throw new BusinessRuleError('请先配置管理员专属中转地址和 API Key。');
    return provider;
  }

  private isInternalDefaultModelId(modelId: unknown) {
    return typeof modelId === 'string'
      && /^platform-(?:text|image|video|audio)-default$/i.test(modelId.trim());
  }

  private configuredProviderModelId(
    adminId: string,
    providerScope: AiRouteProviderScope,
    providerId: string,
    capability: AiCapability,
  ) {
    const requiredCapability = capability === 'multimodal' ? 'text' : capability;
    if (providerScope === 'shared') {
      const row = this.database.prepare(`
        SELECT m.model_id
        FROM ai_models m
        JOIN ai_providers p ON p.id = m.provider_id
        WHERE m.provider_id = ?
          AND m.catalog_visible = 1
          AND m.enabled = 1
          AND p.enabled = 1
          AND (m.capability = ? OR (? = 'text' AND m.capability = 'multimodal'))
        ORDER BY m.version DESC, m.display_name, m.model_id
        LIMIT 1
      `).get(providerId, requiredCapability, requiredCapability) as { model_id?: string } | undefined;
      return typeof row?.model_id === 'string' && row.model_id.trim() ? row.model_id.trim() : null;
    }

    const rows = this.database.prepare(`
      SELECT pm.model_id, pm.capabilities_json
      FROM admin_ai_provider_models pm
      JOIN admin_ai_providers p ON p.id = pm.provider_id
      WHERE pm.provider_id = ? AND p.admin_user_id = ?
        AND pm.enabled = 1 AND p.enabled = 1
      ORDER BY pm.updated_at DESC, pm.display_name, pm.model_id
    `).all(providerId, adminId) as Array<{ model_id?: string; capabilities_json?: string }>;
    const match = rows.find((row) => {
      if (typeof row.model_id !== 'string' || !row.model_id.trim()) return false;
      try {
        const capabilities = JSON.parse(String(row.capabilities_json || '[]'));
        return Array.isArray(capabilities)
          && (capabilities.includes(requiredCapability) || (requiredCapability === 'text' && capabilities.includes('multimodal')));
      } catch {
        return false;
      }
    });
    return match?.model_id?.trim() || null;
  }

  adminAiRuntimeProviders(    adminId: string,
    capability: AiCapability,
    catalogModelId?: string,
    requestedModel?: string,
  ) {
    const routeCapability = adminRouteCapability(capability);
    const candidates: AdminAiRuntimeProvider[] = [];
    const seen = new Set<string>();
    const addCandidate = (
      providerScopeInput: unknown,
      providerId: string | null | undefined,
      upstreamModelId: string | null | undefined,
      routeSource: AdminAiRuntimeProvider['route_source'],
      role: AdminAiRuntimeProvider['role'],
      requestProtocol?: unknown,
    ) => {
      if (!providerId) return;
      const providerScope = normalizeAiRouteProviderScope(providerScopeInput);
      const candidateKey = `${providerScope}:${providerId}:${upstreamModelId ?? ''}`;
      if (seen.has(candidateKey)) return;
      const provider = providerScope === 'shared'
        ? this.database.prepare(`
            SELECT id, name, protocol, base_url, encrypted_api_key, capabilities_json,
                   timeout_ms, max_concurrency
            FROM ai_providers
            WHERE id = ? AND enabled = 1
          `).get(providerId)
        : this.database.prepare(`
            SELECT id, name, protocol, base_url, encrypted_api_key, capabilities_json,
                   timeout_ms, max_concurrency
            FROM admin_ai_providers
            WHERE id = ? AND admin_user_id = ? AND enabled = 1
          `).get(providerId, adminId);
      if (!provider) return;
      const typedProvider = provider as unknown as AdminAiProviderCredential & { capabilities_json: string };
      if (!providerSupportsCapability(typedProvider.capabilities_json, routeCapability)) return;
      const configuredModelId = typeof upstreamModelId === 'string' && upstreamModelId.trim()
        ? upstreamModelId.trim().slice(0, 240)
        : requestedModel || '';
      const modelId = this.isInternalDefaultModelId(configuredModelId)
        ? this.configuredProviderModelId(adminId, providerScope, providerId, routeCapability) ?? ''
        : configuredModelId;
      seen.add(`${providerScope}:${providerId}:${modelId}`);
      candidates.push({
        id: typedProvider.id,
        name: typedProvider.name,
        protocol: typedProvider.protocol,
        base_url: typedProvider.base_url,
        encrypted_api_key: typedProvider.encrypted_api_key,
        timeout_ms: typedProvider.timeout_ms,
        max_concurrency: typedProvider.max_concurrency,
        model_id: modelId,
        request_protocol: effectiveImageRequestProtocol(requestProtocol, routeCapability),
        provider_scope: providerScope,
        route_source: routeSource,
        role,
      });
    };
    if (catalogModelId) {
      const binding = this.database.prepare(`
        SELECT b.provider_scope, b.provider_id, b.upstream_model_id, b.request_protocol,
               b.backup_provider_scope, b.backup_provider_id, b.backup_upstream_model_id
        FROM admin_ai_model_bindings b
        WHERE b.admin_user_id = ? AND b.catalog_model_id = ?
          AND b.enabled = 1
      `).get(adminId, catalogModelId) as {
        provider_scope: AiRouteProviderScope;
        provider_id: string;
        upstream_model_id: string;
        request_protocol?: string | null;
        backup_provider_scope: AiRouteProviderScope | null;
        backup_provider_id: string | null;
        backup_upstream_model_id: string | null;
      } | undefined;
      if (binding) {
        addCandidate(
          binding.provider_scope,
          binding.provider_id,
          binding.upstream_model_id,
          'binding',
          'primary',
          binding.request_protocol,
        );
        addCandidate(
          binding.backup_provider_scope,
          binding.backup_provider_id,
          binding.backup_upstream_model_id,
          'binding',
          'backup',
          binding.request_protocol,
        );
        if (candidates.length) return candidates;
      }
    }
    const route = this.database.prepare(`
      SELECT r.provider_scope, r.provider_id, r.upstream_model_id,
             r.backup_provider_scope, r.backup_provider_id, r.backup_upstream_model_id
      FROM admin_ai_routes r
      WHERE r.admin_user_id = ? AND r.capability = ? AND r.enabled = 1
    `).get(adminId, routeCapability) as {
      provider_scope: AiRouteProviderScope;
      provider_id: string;
      upstream_model_id: string | null;
      backup_provider_scope: AiRouteProviderScope | null;
      backup_provider_id: string | null;
      backup_upstream_model_id: string | null;
    } | undefined;
    if (!route) return candidates;
    addCandidate(route.provider_scope, route.provider_id, route.upstream_model_id, 'capability', 'primary');
    addCandidate(
      route.backup_provider_scope,
      route.backup_provider_id,
      route.backup_upstream_model_id,
      'capability',
      'backup',
    );
    return candidates;
  }

  adminAiRuntimeProvider(
    adminId: string,
    capability: AiCapability,
    catalogModelId?: string,
    requestedModel?: string,
  ) {
    return this.adminAiRuntimeProviders(adminId, capability, catalogModelId, requestedModel)[0];
  }

  adminAiRuntimeCatalog(adminId: string) {
    const capabilities: Array<[string, AiCapability]> = [
      ['text', 'text'],
      ['image', 'image'],
      ['video', 'video'],
      ['audio', 'audio'],
    ];
    type RuntimeSummary = {
      ready: boolean;
      source: 'admin-personal' | 'platform-shared' | 'unavailable';
      provider_name?: string;
      catalog_model_id?: string;
      catalog_model_key?: string;
      model_id?: string;
      upstream_model_id?: string;
      request_protocol?: ImageRequestProtocol;
      route_source?: 'binding' | 'capability';
      backup_provider_name?: string;
      backup_model_id?: string;
      backup_upstream_model_id?: string;
      failover_ready?: boolean;
    };
    const capabilityRuntime = Object.fromEntries(capabilities.map(([key, capability]) => {
      const bindingModel = this.database.prepare(`
        SELECT m.id, m.model_id, m.enabled
        FROM admin_ai_model_bindings b
        JOIN ai_models m ON m.id = b.catalog_model_id
        WHERE b.admin_user_id = ? AND b.enabled = 1 AND m.catalog_visible = 1
          AND ((? = 'text' AND m.capability IN ('text', 'multimodal')) OR m.capability = ?)
        ORDER BY m.version DESC, m.display_name LIMIT 1
      `).get(adminId, capability, capability) as { id: string; model_id: string; enabled: number } | undefined;
      const defaultCatalogModel = this.database.prepare(`
        SELECT id, model_id, enabled
        FROM ai_models
        WHERE catalog_visible = 1 AND enabled = 1
          AND ((? = 'text' AND capability IN ('text', 'multimodal')) OR capability = ?)
        ORDER BY version DESC, display_name LIMIT 1
      `).get(capability, capability) as { id: string; model_id: string; enabled: number } | undefined;
      const catalogModel = bindingModel ?? defaultCatalogModel;
      const providers = this.adminAiRuntimeProviders(
        adminId,
        capability,
        catalogModel?.id,
        catalogModel?.model_id,
      );
      const provider = providers[0];
      if (provider) {
        return [key, {
          ready: Boolean(catalogModel?.enabled)
            && providers.some((candidate) => Boolean(candidate.base_url && candidate.encrypted_api_key && candidate.model_id)),
          source: provider.provider_scope === 'shared' ? 'platform-shared' : 'admin-personal',
          provider_name: provider.name,
          catalog_model_id: catalogModel?.id,
          catalog_model_key: catalogModel?.model_id,
          model_id: provider.model_id,
          upstream_model_id: provider.model_id,
          request_protocol: provider.request_protocol,
          route_source: provider.route_source,
          backup_provider_name: providers[1]?.name,
          backup_model_id: providers[1]?.model_id,
          backup_upstream_model_id: providers[1]?.model_id,
          failover_ready: providers.length > 1,
        }];
      }
      const shared = this.database.prepare(`
        SELECT m.id AS catalog_model_id, m.model_id, p.enabled AS provider_enabled
        FROM ai_models m JOIN ai_providers p ON p.id = m.provider_id
        WHERE m.catalog_visible = 1 AND m.enabled = 1 AND p.enabled = 1
          AND ((? = 'text' AND m.capability IN ('text', 'multimodal')) OR m.capability = ?)
        ORDER BY m.version DESC, m.display_name LIMIT 1
      `).get(capability, capability) as { catalog_model_id: string; model_id: string; provider_enabled: number } | undefined;
      const settings = this.database.prepare(`SELECT * FROM ai_platform_settings WHERE id = 'global'`)
        .get() as Record<string, number>;
      const settingEnabled = Boolean(settings.enabled && settings[capabilitySettingName(capability)]);
      if (shared) {
        return [key, {
          ready: settingEnabled && Boolean(shared.provider_enabled),
          source: 'platform-shared',
          provider_name: '平台共享中转',
          catalog_model_id: shared.catalog_model_id,
          catalog_model_key: shared.model_id,
          model_id: shared.model_id,
          upstream_model_id: shared.model_id,
          request_protocol: capability === 'image' ? 'openai-images' : undefined,
        }];
      }
      return [key, { ready: false, source: 'unavailable' }];
    })) as Record<string, RuntimeSummary>;
    const modelRows = this.database.prepare(`
      SELECT id AS catalog_model_id, model_id, capability, enabled
      FROM ai_models
      WHERE catalog_visible = 1 AND (enabled = 1 OR capability = 'image')
      ORDER BY capability, display_name
    `).all() as Array<{
      catalog_model_id: string;
      model_id: string;
      capability: AiCapability;
      enabled: number;
    }>;
    const modelRoutes = modelRows.map((model) => {
      const providers = this.adminAiRuntimeProviders(adminId, model.capability, model.catalog_model_id, model.model_id);
      const provider = providers[0];
      const fallback = capabilityRuntime[model.capability === 'multimodal' ? 'text' : model.capability];
      return {
        catalog_model_id: model.catalog_model_id,
        model_id: model.model_id,
        capability: model.capability === 'multimodal' ? 'text' : model.capability,
        ready: Boolean(model.enabled) && (provider
          ? providers.some((candidate) => Boolean(candidate.base_url && candidate.encrypted_api_key && candidate.model_id))
          : fallback?.ready ?? false),
        source: provider?.id
          ? provider.provider_scope === 'shared' ? 'platform-shared' as const : 'admin-personal' as const
          : fallback?.source ?? 'unavailable' as const,
        provider_name: provider?.name ?? fallback?.provider_name,
        upstream_model_id: provider?.model_id ?? fallback?.model_id ?? model.model_id,
        request_protocol: provider?.request_protocol ?? fallback?.request_protocol,
        route_source: provider?.route_source ?? fallback?.route_source,
      };
    });
    return {
      ...capabilityRuntime,
      models: modelRoutes,
    };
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
    const capability = String(current.capability) as AiCapability;
    const providerId = typeof patch.providerId === 'string' && patch.providerId.trim()
      ? patch.providerId.trim()
      : String(current.provider_id);
    const provider = this.database.prepare('SELECT id, capabilities_json FROM ai_providers WHERE id = ?')
      .get(providerId) as { id: string; capabilities_json: string } | undefined;
    if (!provider) throw new BusinessRuleError('AI 服务商不存在。');
    if (!providerSupportsCapability(provider.capabilities_json, capability)) {
      throw new BusinessRuleError('该服务商未声明支持此模型能力。');
    }
    const dimensions = 'pricingDimensions' in patch ? JSON.stringify(patch.pricingDimensions ?? {}) : String(current.pricing_dimensions_json);
    this.database.prepare(`
      UPDATE ai_models SET provider_id = ?, display_name = ?, upstream_cost_micros = ?, upstream_currency = ?,
        retail_price_fen = ?, points_cost = ?, input_points_per_million = ?, output_points_per_million = ?,
        pricing_dimensions_json = ?, enabled = ?,
        version = version + 1, updated_at = ? WHERE id = ?
    `).run(
      providerId,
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
      providerId,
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
    const provider = this.database.prepare('SELECT id, capabilities_json FROM ai_providers WHERE id = ?')
      .get(providerId) as { id: string; capabilities_json: string } | undefined;
    if (!provider) throw new BusinessRuleError('AI 服务商不存在。');
    const displayName = typeof input.displayName === 'string' ? input.displayName.trim() : '';
    const modelId = typeof input.modelId === 'string' ? input.modelId.trim() : '';
    if (!displayName || !modelId) throw new BusinessRuleError('模型名称和模型 ID 不能为空。');
    const capabilities = new Set<AiCapability>(['text', 'image', 'video', 'audio', 'multimodal']);
    const capability = input.capability as AiCapability;
    if (!capabilities.has(capability)) throw new BusinessRuleError('模型能力类型无效。');
    if (!providerSupportsCapability(provider.capabilities_json, capability)) {
      throw new BusinessRuleError('该服务商未声明支持此模型能力。');
    }
    const endpoints = new Set(['chat/completions', 'images/generations', 'images/edits', 'videos/generations', 'audio/speech']);
    const endpointPath = typeof input.endpointPath === 'string' ? input.endpointPath.replace(/^\/+|v1\//g, '') : '';
    if (!endpoints.has(endpointPath)) throw new BusinessRuleError('模型接口路径不在允许列表中。');
    const billingUnits = new Set(['request', 'image', 'second', 'token', 'character']);
    const billingUnit = typeof input.billingUnit === 'string' ? input.billingUnit : '';
    if (!billingUnits.has(billingUnit)) throw new BusinessRuleError('模型计费单位无效。');
    const upstreamCostMicros = Number(input.upstreamCostMicros ?? 0);
    const retailPriceFen = Number(input.retailPriceFen ?? 0);
    const pointsCost = Number(input.pointsCost ?? 0);
    const minimumRetailPriceFen = Number(input.minimumRetailPriceFen ?? 0);
    const inputPointsPerMillion = Number(input.inputPointsPerMillion ?? 0);
    const outputPointsPerMillion = Number(input.outputPointsPerMillion ?? 0);
    for (const value of [upstreamCostMicros, retailPriceFen, minimumRetailPriceFen, pointsCost, inputPointsPerMillion, outputPointsPerMillion]) {
      if (!Number.isInteger(value) || value < 0) throw new BusinessRuleError('模型成本、售价和积分必须是非负整数。');
    }
    const id = `model-${randomUUID()}`;
    const timestamp = nowIso();
    this.database.prepare(`
      INSERT INTO ai_models (
        id, provider_id, display_name, model_id, capability, endpoint_path,
        billing_unit, upstream_cost_micros, upstream_currency, retail_price_fen,
        minimum_retail_price_fen, points_cost, input_points_per_million, output_points_per_million,
        pricing_dimensions_json, enabled, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
      minimumRetailPriceFen,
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
    skillRunId?: string;
    skillRunItemKey?: string;
    chargeCategory?: ChargeCategory;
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
      const model = this.resolveRuntimeModel(options.requestedModel, cleanEndpoint, options.userId);
      const adminRuntimeProviders = user?.role === 'admin'
        ? this.adminAiRuntimeProviders(options.userId, model.capability, model.id, model.model_id)
        : [];
      const usableAdminRuntimeProviders = adminRuntimeProviders.filter((provider) => (
        Boolean(provider.base_url && provider.encrypted_api_key && provider.model_id)
      ));
      const adminRuntimeProvider = usableAdminRuntimeProviders[0];
      const runtimeProviders = adminRuntimeProvider
        ? usableAdminRuntimeProviders
        : [{
          id: model.provider_id,
          name: model.provider_name,
          protocol: model.protocol,
          base_url: model.base_url,
          encrypted_api_key: model.encrypted_api_key,
          timeout_ms: model.timeout_ms,
          max_concurrency: model.max_concurrency,
          model_id: model.model_id,
          provider_scope: 'shared' as const,
          route_source: 'capability' as const,
          role: 'primary' as const,
        }];
      const runtimeProvider = runtimeProviders[0];
      const runtimeIsAdmin = Boolean(adminRuntimeProvider);
      const runtimeModelAvailable = runtimeProviders.some((provider) => Boolean(provider.model_id));
      const runtimeProviderForValidation = adminRuntimeProvider ?? {
        id: model.provider_id,
        name: model.provider_name,
        protocol: model.protocol,
        base_url: model.base_url,
        encrypted_api_key: model.encrypted_api_key,
        timeout_ms: model.timeout_ms,
        max_concurrency: model.max_concurrency,
        model_id: model.model_id,
        provider_scope: 'shared' as const,
        route_source: 'capability' as const,
        role: 'primary' as const,
      };
      const capabilitySetting = model.capability === 'multimodal' ? 'text_enabled' : `${model.capability}_enabled`;
      if (!settings[capabilitySetting]) throw new BusinessRuleError(`平台${model.capability}模型服务当前已关闭。`);
      if (!model.model_enabled || (!runtimeIsAdmin && !model.provider_enabled)) throw new BusinessRuleError('该 AI 模型当前已停用。');
      if (!runtimeModelAvailable) throw new BusinessRuleError('该' + model.capability + '服务商尚未配置可用的上游模型，请在 AI 服务后台同步或选择真实模型 ID。');
      if (!runtimeProviderForValidation.base_url) throw new BusinessRuleError('AI 服务商地址尚未配置。');
      if (!runtimeProviderForValidation.encrypted_api_key) throw new BusinessRuleError('AI 服务密钥尚未配置。');
      const staleJobs = this.database.prepare(`
        SELECT j.id, j.skill_run_id, j.skill_run_item_key FROM ai_jobs j JOIN ai_models m ON m.id = j.model_id
        WHERE COALESCE(j.runtime_provider_id, m.provider_id) IN (${runtimeProviders.map(() => '?').join(', ')})
          AND j.status = 'running' AND j.updated_at < ?
      `).all(...runtimeProviders.map((provider) => provider.id), new Date(Date.now() - 24 * 60 * 60_000).toISOString()) as unknown as Array<{
        id: string;
        skill_run_id: string | null;
        skill_run_item_key: string | null;
      }>;
      for (const stale of staleJobs) {
        if (stale.skill_run_id && stale.skill_run_item_key) {
          this.database.prepare(`
            UPDATE skill_run_items SET status = 'failed', charged_points = 0, error = ?, updated_at = ?
            WHERE skill_run_id = ? AND item_key = ?
          `).run('上游任务超时，系统已自动释放积分。', nowIso(), stale.skill_run_id, stale.skill_run_item_key);
        } else {
          restoreReservedPoints(this.database, stale.id, 'AI 任务超时，系统自动退还预扣积分。');
        }
        this.database.prepare(`UPDATE ai_jobs SET status = 'failed', charged_points = 0, error = ?, updated_at = ? WHERE id = ?`)
          .run('上游任务超时，系统已自动释放积分。', nowIso(), stale.id);
        if (stale.skill_run_id) this.finalizeSkillRunIfComplete(stale.skill_run_id);
      }
      const running = this.database.prepare(`
        SELECT COUNT(*) AS count FROM ai_jobs j JOIN ai_models m ON m.id = j.model_id
        WHERE COALESCE(j.runtime_provider_id, m.provider_id) IN (${runtimeProviders.map(() => '?').join(', ')}) AND j.status = 'running'
      `).get(...runtimeProviders.map((provider) => provider.id)) as { count: number };
      if (Number(running.count) >= Math.max(1, runtimeProvider.max_concurrency)) {
        throw new BusinessRuleError('当前模型服务已达到并发上限，请稍后重试。');
      }
      const requestedUnits = model.billing_unit === 'character' ? options.characters ?? options.units : options.units;
      const units = Math.max(1, Math.min(1_000_000, Math.trunc(requestedUnits)));
      const calculatedPoints = pointsForModel(model, units, {
        inputTokens: options.inputTokens,
        outputTokens: options.maxOutputTokens,
        units,
      });
      let skillRunItem: {
        id: string;
        model_id: string | null;
        request_units: number;
        quoted_points: number;
        charge_category: ChargeCategory;
        provider_mode: ProviderMode;
        status: string;
        run_status: string;
      } | undefined;
      if (options.skillRunId) {
        if (!options.skillRunItemKey) throw new BusinessRuleError('缺少 Skill 报价项目标识。');
        skillRunItem = this.database.prepare(`
          SELECT i.*, r.status AS run_status
          FROM skill_run_items i JOIN skill_runs r ON r.id = i.skill_run_id
          WHERE i.skill_run_id = ? AND i.item_key = ? AND r.user_id = ?
        `).get(options.skillRunId, options.skillRunItemKey, options.userId) as typeof skillRunItem;
        if (!skillRunItem) throw new BusinessRuleError('Skill 报价项目不存在。');
        if (skillRunItem.run_status !== 'running' || skillRunItem.status !== 'quoted') {
          throw new BusinessRuleError('Skill 报价项目当前不能执行。');
        }
        if (skillRunItem.provider_mode !== 'platform') throw new BusinessRuleError('自定义中转项目不能使用平台托管接口。');
        if (skillRunItem.model_id !== model.id || skillRunItem.request_units !== units) {
          throw new BusinessRuleError('实际模型或数量与已确认报价不一致，请重新报价。');
        }
      }
      const points = skillRunItem ? skillRunItem.quoted_points : calculatedPoints;
      const chargeCategory = skillRunItem?.charge_category
        ?? options.chargeCategory
        ?? chargeCategoryForCapability(model.capability);
      const timestamp = nowIso();
      const jobId = randomUUID();
      const runtimeModelId = runtimeProvider.model_id || model.model_id;
      const snapshot = {
        modelId: model.model_id,
        runtimeProviderId: runtimeProvider.id,
        runtimeProviderName: runtimeProvider.name,
        runtimeModelId,
        runtimeRouteSource: runtimeProvider.route_source,
        displayName: model.display_name,
        capability: model.capability,
        billingUnit: model.billing_unit,
        units,
        upstreamCostMicros: model.upstream_cost_micros,
        upstreamCurrency: model.upstream_currency,
        retailPriceFen: model.retail_price_fen,
        points,
        pointsCost: model.points_cost,
        pricingDimensions: parsePricingDimensions(model.pricing_dimensions_json),
        inputPointsPerMillion: model.input_points_per_million,
        outputPointsPerMillion: model.output_points_per_million,
      };
      this.database.prepare(`
        INSERT INTO ai_jobs (
          id, user_id, model_id, skill_run_id, skill_run_item_key, charge_category,
          reference_key, request_units, quoted_points,
          reserved_points, charged_points, provider_cost_micros, retail_amount_fen,
          status, provider_job_id, runtime_provider_id, runtime_provider_name, runtime_base_url,
          runtime_encrypted_api_key, runtime_timeout_ms, runtime_model_id,
          runtime_failover_count, runtime_attempts_json,
          pricing_snapshot_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'reserved', NULL, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
      `).run(
        jobId,
        options.userId,
        model.id,
        options.skillRunId ?? null,
        options.skillRunItemKey ?? null,
        chargeCategory,
        scopedReferenceKey,
        units,
        points,
        points,
        model.upstream_cost_micros * units,
        model.retail_price_fen * units,
        runtimeProvider.id,
        runtimeProvider.name,
        runtimeProvider.base_url,
        runtimeProvider.encrypted_api_key,
        runtimeProvider.timeout_ms,
        runtimeModelId,
        '[]',
        JSON.stringify(snapshot),
        timestamp,
        timestamp,
      );
      if (skillRunItem) {
        this.database.prepare(`
          UPDATE skill_run_items SET status = 'running', ai_job_id = ?, updated_at = ? WHERE id = ?
        `).run(jobId, timestamp, skillRunItem.id);
      } else if (points > 0) {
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
      return { jobId, points, units, model, runtimeProvider, runtimeProviders, snapshot };
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  private resolveRuntimeModel(requestedModel: string, endpointPath: string, adminUserId?: string) {
    const query = this.database.prepare(`
      SELECT m.*, m.enabled AS model_enabled, p.name AS provider_name, p.protocol,
             p.base_url, p.encrypted_api_key, p.enabled AS provider_enabled, p.timeout_ms, p.max_concurrency
      FROM ai_models m JOIN ai_providers p ON p.id = m.provider_id
      WHERE m.catalog_visible = 1 AND m.model_id = ? AND m.endpoint_path = ?
      ORDER BY m.enabled DESC LIMIT 1
    `);
    const resolutionAlias = requestedModel.match(/^(gpt-image-2|nano-banana-pro)-(?:2k|4k)$/i);
    const modelCandidates = [
      requestedModel,
      ...(resolutionAlias ? [resolutionAlias[1].toLowerCase()] : []),
      ...( /^(?:gemini-3-pro-image(?:-(?:preview|run))?|nanobananapro)$/i.test(requestedModel) ? ['nano-banana-pro'] : []),
      ...( /^(?:gemini-3\.1-flash-image(?:-(?:preview|run))?|nano-banana-2)$/i.test(requestedModel) ? ['nanobanana2'] : []),
    ].filter((modelId, index, candidates) => candidates.indexOf(modelId) === index);
    // Nano Banana image relays commonly expose reference-image generation
    // through OpenAI's chat endpoint. Billing is still cataloged as an image
    // model under images/generations, so resolve the pricing row independently
    // from the upstream protocol used by the request.
    const isChatImageModel = modelCandidates.some((modelId) => {
      const compact = modelId.toLowerCase().replace(/[\s_.-]+/g, '');
      return compact.includes('nanobanana')
        || compact.includes('gemini31flashimage')
        || compact.includes('gemini25flashimage')
        || compact.includes('gemini3proimage');
    });
    const endpointCandidates = endpointPath === 'images/edits'
      ? [endpointPath, 'images/generations']
      : endpointPath === 'chat/completions' && isChatImageModel
        ? [endpointPath, 'images/generations']
        : [endpointPath];

    for (const modelId of modelCandidates) {
      for (const candidateEndpoint of endpointCandidates) {
        const match = query.get(modelId, candidateEndpoint) as AiModelRuntimeRow | undefined;
        if (match) return match;
      }
    }

    // Older workbench state could persist the administrator relay's upstream
    // model ID (for example, gemini-3-pro-image) instead of the local catalog
    // model ID (nano-banana-pro). Resolve that legacy value through the
    // administrator's exact model binding before rejecting the request.
    if (adminUserId) {
      const boundQuery = this.database.prepare(`
        SELECT m.*, m.enabled AS model_enabled, p.name AS provider_name, p.protocol,
               p.base_url, p.encrypted_api_key, p.enabled AS provider_enabled, p.timeout_ms, p.max_concurrency
        FROM admin_ai_model_bindings b
        JOIN ai_models m ON m.id = b.catalog_model_id
        JOIN ai_providers p ON p.id = m.provider_id
        WHERE b.admin_user_id = ? AND b.enabled = 1 AND b.upstream_model_id = ?
          AND m.catalog_visible = 1 AND m.endpoint_path = ?
        ORDER BY m.enabled DESC, m.version DESC LIMIT 1
      `);
      for (const candidateEndpoint of endpointCandidates) {
        const match = boundQuery.get(adminUserId, requestedModel, candidateEndpoint) as AiModelRuntimeRow | undefined;
        if (match) return match;
      }

      const routeQuery = this.database.prepare(`
        SELECT m.*, m.enabled AS model_enabled, p.name AS provider_name, p.protocol,
               p.base_url, p.encrypted_api_key, p.enabled AS provider_enabled, p.timeout_ms, p.max_concurrency
        FROM admin_ai_routes r
        LEFT JOIN admin_ai_providers ap
          ON r.provider_scope = 'admin' AND ap.id = r.provider_id AND ap.admin_user_id = r.admin_user_id
        LEFT JOIN ai_providers sp
          ON r.provider_scope = 'shared' AND sp.id = r.provider_id
        JOIN ai_models m ON m.capability = CASE WHEN ? = 'chat/completions' THEN 'text' ELSE 'image' END
          AND m.endpoint_path = ?
        JOIN ai_providers p ON p.id = m.provider_id
        WHERE r.admin_user_id = ? AND r.enabled = 1 AND r.upstream_model_id = ?
          AND m.catalog_visible = 1
          AND ((r.provider_scope = 'admin' AND ap.enabled = 1)
            OR (r.provider_scope = 'shared' AND sp.enabled = 1))
        ORDER BY m.version DESC, m.display_name LIMIT 1
      `);
      for (const candidateEndpoint of endpointCandidates) {
        const match = routeQuery.get(candidateEndpoint, candidateEndpoint, adminUserId, requestedModel) as AiModelRuntimeRow | undefined;
        if (match) return match;
      }
    }
    throw new BusinessRuleError(`该请求模型没有配置积分价格：${requestedModel}（${endpointPath}）。`);
  }

  markManagedJobPending(jobId: string, providerJobId = '') {
    this.database.prepare(`
      UPDATE ai_jobs SET provider_job_id = NULLIF(?, ''), status = 'running', updated_at = ?
      WHERE id = ? AND status IN ('reserved', 'running')
    `).run(providerJobId.slice(0, 240), nowIso(), jobId);
    return this.database.prepare('SELECT * FROM ai_jobs WHERE id = ?').get(jobId);
  }

  switchManagedJobProvider(
    jobId: string,
    provider: AdminAiRuntimeProvider,
    failure: { status?: number; error: string },
    failedProvider?: AdminAiRuntimeProvider,
  ) {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const job = this.database.prepare(`
        SELECT status, pricing_snapshot_json, runtime_attempts_json, runtime_failover_count
        FROM ai_jobs WHERE id = ?
      `).get(jobId) as {
        status: string;
        pricing_snapshot_json: string;
        runtime_attempts_json: string;
        runtime_failover_count: number;
      } | undefined;
      if (!job) throw new BusinessRuleError('AI 任务不存在。');
      if (!['reserved', 'running'].includes(job.status)) {
        this.database.exec('COMMIT');
        return;
      }
      const attempts = (() => {
        try {
          const parsed = JSON.parse(job.runtime_attempts_json || '[]');
          return Array.isArray(parsed) ? parsed.slice(-7) as Array<Record<string, unknown>> : [];
        } catch {
          return [];
        }
      })();
      const failed = failedProvider ?? provider;
      attempts.push({
        providerId: failed.id,
        providerName: failed.name,
        modelId: failed.model_id,
        role: failed.role,
        status: failure.status ?? null,
        error: failure.error.slice(0, 500),
        attemptedAt: nowIso(),
      });
      const failoverCount = Math.max(0, Number(job.runtime_failover_count) || 0) + 1;
      const snapshot = parsePricingDimensions(job.pricing_snapshot_json);
      snapshot.runtimeProviderId = provider.id;
      snapshot.runtimeProviderName = provider.name;
      snapshot.runtimeModelId = provider.model_id;
      snapshot.runtimeRouteSource = provider.route_source;
      snapshot.runtimeFailoverCount = failoverCount;
      this.database.prepare(`
        UPDATE ai_jobs SET
          runtime_provider_id = ?, runtime_provider_name = ?, runtime_base_url = ?,
          runtime_encrypted_api_key = ?, runtime_timeout_ms = ?, runtime_model_id = ?,
          runtime_failover_count = ?, runtime_attempts_json = ?, pricing_snapshot_json = ?, updated_at = ?
        WHERE id = ? AND status IN ('reserved', 'running')
      `).run(
        provider.id,
        provider.name,
        provider.base_url,
        provider.encrypted_api_key,
        provider.timeout_ms,
        provider.model_id,
        failoverCount,
        JSON.stringify(attempts),
        JSON.stringify(snapshot),
        nowIso(),
        jobId,
      );
      this.database.exec('COMMIT');
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  managedJobForUser(jobId: string, userId: string) {
    return this.database.prepare(`
      SELECT j.id, j.user_id, j.provider_job_id, j.status, j.quoted_points,
             j.reserved_points, j.charged_points, j.error, j.created_at, j.updated_at,
              m.endpoint_path, m.pricing_dimensions_json,
              COALESCE(j.runtime_base_url, p.base_url) AS base_url,
              COALESCE(j.runtime_encrypted_api_key, p.encrypted_api_key) AS encrypted_api_key,
              COALESCE(j.runtime_timeout_ms, p.timeout_ms) AS timeout_ms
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
        skill_run_id: string | null; skill_run_item_key: string | null; pricing_snapshot_json: string;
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
        const priceSnapshot = parsePricingDimensions(job.pricing_snapshot_json);
        const snapshotPricingModel = {
          billing_unit: (priceSnapshot.billingUnit ?? job.billing_unit) as AiModelRuntimeRow['billing_unit'],
          points_cost: Number(priceSnapshot.pointsCost ?? job.points_cost),
          input_points_per_million: Number(priceSnapshot.inputPointsPerMillion ?? job.input_points_per_million),
          output_points_per_million: Number(priceSnapshot.outputPointsPerMillion ?? job.output_points_per_million),
          pricing_dimensions_json: JSON.stringify(priceSnapshot.pricingDimensions ?? parsePricingDimensions(job.pricing_dimensions_json)),
        };
        const hasActualUsage = Number.isFinite(usage.units)
          || Number.isFinite(usage.inputTokens)
          || Number.isFinite(usage.outputTokens);
        const actualPoints = hasActualUsage
          ? Math.min(job.reserved_points, pointsForModel(snapshotPricingModel, usage.units ?? job.request_units, usage))
          : job.reserved_points;
        const refundAmount = Math.max(0, job.reserved_points - actualPoints);
        if (refundAmount > 0 && !job.skill_run_id) {
          restoreReservedAmount(this.database, job.id, refundAmount, 'AI 任务按实际用量结算，退还未使用积分。', 'partial-refund');
        }
        const wallet = this.database.prepare('SELECT balance FROM wallets WHERE user_id = ?')
          .get(job.user_id) as { balance: number };
        this.database.prepare(`
          INSERT INTO wallet_transactions (
            id, user_id, kind, amount, balance_after, generation_job_id, skill_run_id,
            reference_key, note, created_at
          ) VALUES (?, ?, 'consume', 0, ?, ?, ?, ?, 'AI 任务结算完成', ?)
        `).run(randomUUID(), job.user_id, wallet.balance, job.id, job.skill_run_id, `ai-job:${job.id}:consume`, timestamp);
        this.database.prepare(`
          UPDATE ai_jobs SET status = 'succeeded', charged_points = ?,
            error = NULL, updated_at = ? WHERE id = ?
        `).run(actualPoints, timestamp, job.id);
      } else {
        if (!job.skill_run_id) restoreReservedPoints(this.database, job.id, 'AI 任务失败，退还预扣积分');
        this.database.prepare(`
          UPDATE ai_jobs SET status = 'failed', charged_points = 0, error = ?, updated_at = ? WHERE id = ?
        `).run(error.slice(0, 1000), timestamp, job.id);
      }
      if (job.skill_run_id && job.skill_run_item_key) {
        const settledJob = this.database.prepare(`SELECT charged_points FROM ai_jobs WHERE id = ?`)
          .get(job.id) as { charged_points: number };
        this.database.prepare(`
          UPDATE skill_run_items SET status = ?, charged_points = ?, error = ?, updated_at = ?
          WHERE skill_run_id = ? AND item_key = ?
        `).run(
          success ? 'succeeded' : 'failed',
          success ? settledJob.charged_points : 0,
          success ? null : error.slice(0, 1000),
          timestamp,
          job.skill_run_id,
          job.skill_run_item_key,
        );
        this.finalizeSkillRunIfComplete(job.skill_run_id);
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
